import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  expandHome,
  isPathWithinRoots,
  negotiateWireProtocol,
  resolveModel,
  type LoaConfig,
  type PermissionMode,
  type SecretResolver,
} from "@loa-ai/core";
import type { LocalGatewayServer } from "@loa-ai/gateway";
import type { ToolRegistry } from "./registry.js";

const execFileAsync = promisify(execFile);

export interface InvokeAgentInput {
  tool: string;
  subscription: string;
  model: string;
  prompt: string;
  cwd: string;
  permissionMode?: PermissionMode;
  timeoutSec?: number;
  extraFiles?: string[];
}

export interface InvokeAgentResult {
  runId: string;
  tool: string;
  subscription: string;
  model: string;
  protocol: "openai" | "anthropic";
  status: "succeeded" | "failed" | "timed_out";
  exitCode: number | null;
  durationMs: number;
  summary: string;
  changedFiles: string[];
  usage: {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  logPath: string;
}

export interface InvokeAgentDeps {
  config: LoaConfig;
  secretResolver: SecretResolver;
  gateway: LocalGatewayServer;
  toolRegistry: ToolRegistry;
}

async function captureGitStatusSet(cwd: string): Promise<Set<string> | null> {
  try {
    const { stdout } = await execFileAsync("git", ["status", "--porcelain"], {
      cwd,
      timeout: 5000,
    });
    const set = new Set<string>();
    for (const line of stdout.split("\n")) {
      if (line.trim().length > 0) {
        set.add(line);
      }
    }
    return set;
  } catch {
    return null;
  }
}

function extractChangedPaths(before: Set<string> | null, after: Set<string> | null): string[] {
  if (!after) return [];
  const changed: string[] = [];
  for (const line of after) {
    if (!before || !before.has(line)) {
      const filePart = line.slice(3).trim();
      if (filePart) changed.push(filePart);
    }
  }
  return changed;
}

function truncateSummary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const omitted = text.length - maxChars;
  return `${text.slice(0, maxChars)}\n\n...[truncated ${omitted} chars; see log_path for full output]`;
}

export async function invokeAgent(
  input: InvokeAgentInput,
  deps: InvokeAgentDeps
): Promise<InvokeAgentResult> {
  const runId = `agt_${crypto.randomBytes(6).toString("hex")}`;
  const startedAt = Date.now();

  const resolvedCwd = path.resolve(expandHome(input.cwd));
  try {
    const stat = await fs.stat(resolvedCwd);
    if (!stat.isDirectory()) {
      throw new Error(`cwd "${resolvedCwd}" is not a directory.`);
    }
  } catch (err) {
    throw new Error(
      `Invalid cwd "${input.cwd}": ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!isPathWithinRoots(resolvedCwd, deps.config.defaults.allowed_cwd_roots)) {
    throw new Error(
      `cwd "${resolvedCwd}" is outside configured defaults.allowed_cwd_roots (${deps.config.defaults.allowed_cwd_roots.join(", ")}).`
    );
  }

  const sub = deps.config.subscriptions[input.subscription];
  if (!sub) {
    throw new Error(
      `Unknown subscription "${input.subscription}". Available: ${Object.keys(deps.config.subscriptions).join(", ") || "(none)"}`
    );
  }
  if (!sub.enabled) {
    throw new Error(`Subscription "${input.subscription}" is disabled.`);
  }

  const model = resolveModel(sub, input.model);
  if (!model) {
    const names = sub.models.map((m) => (m.alias ? `${m.id} (${m.alias})` : m.id)).join(", ");
    throw new Error(
      `Model "${input.model}" not found under "${input.subscription}". Available: ${names}`
    );
  }

  const adapter = deps.toolRegistry.get(input.tool);
  if (!adapter) {
    throw new Error(
      `Unknown tool "${input.tool}". Supported tools: ${deps.toolRegistry.listIds().join(", ")}`
    );
  }

  const toolCfg = deps.config.tools[input.tool];
  if (toolCfg && !toolCfg.enabled) {
    throw new Error(`Tool "${input.tool}" is disabled in config.`);
  }

  const detection = await adapter.detect(toolCfg?.binary);
  if (!detection.installed || !detection.binaryPath) {
    throw new Error(
      `Tool "${input.tool}" is not available locally: ${detection.error ?? "binary not found"}`
    );
  }

  const protocol = negotiateWireProtocol(
    sub,
    model,
    adapter.supportedProtocols(),
    toolCfg?.preferred_protocol
  );
  if (!protocol) {
    throw new Error(
      `No compatible wire protocol between subscription "${input.subscription}" and tool "${input.tool}".`
    );
  }

  const upstreamBaseUrl = protocol === "anthropic" ? sub.endpoints.anthropic : sub.endpoints.openai;
  if (!upstreamBaseUrl) {
    throw new Error(
      `Subscription "${input.subscription}" is missing "${protocol}" endpoint URL.`
    );
  }

  // Fail fast if subscription credential cannot be resolved before spawning child CLI
  await deps.secretResolver.resolve(sub.auth.secret_ref);

  if (!deps.gateway.isRunning) {
    await deps.gateway.start(0);
  }

  const timeoutSec = input.timeoutSec ?? deps.config.defaults.agent_timeout_sec;
  const timeoutMs = timeoutSec * 1000;
  const permissionMode = input.permissionMode ?? toolCfg?.default_permission ?? "workspace_write";

  const beforeGit = await captureGitStatusSet(resolvedCwd);
  const grant = deps.gateway.tokens.mint({
    runId,
    subscriptionId: input.subscription,
    modelId: model.id,
    toolId: input.tool,
    allowedProtocol: protocol,
    upstreamBaseUrl,
    secretRef: sub.auth.secret_ref,
    ttlMs: timeoutMs + 30_000,
  });

  const tempDir = path.join(os.tmpdir(), `loa-run-${runId}`);
  await fs.mkdir(tempDir, { recursive: true, mode: 0o700 });

  let stdout = "";
  let stderr = "";
  let exitCode: number | null = null;
  let timedOut = false;

  try {
    const prepared = await adapter.prepareCommand(
      {
        runId,
        cwd: resolvedCwd,
        prompt: input.prompt,
        modelId: model.id,
        contextWindow: model.context_window,
        permissionMode,
        gatewayBaseUrl: deps.gateway.getRouteBaseUrl(protocol),
        ephemeralToken: grant.token,
        protocol,
        tempDir,
        extraFiles: input.extraFiles,
      },
      detection.binaryPath
    );

    const runResult = await spawnWithTimeout(
      prepared.command,
      prepared.args,
      resolvedCwd,
      { ...process.env, ...prepared.env },
      timeoutMs
    );
    stdout = runResult.stdout;
    stderr = runResult.stderr;
    exitCode = runResult.exitCode;
    timedOut = runResult.timedOut;
  } finally {
    deps.gateway.tokens.revoke(grant.token);
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }

  const afterGit = await captureGitStatusSet(resolvedCwd);
  const changedFiles = extractChangedPaths(beforeGit, afterGit);

  const runLogDir = path.resolve(expandHome(deps.config.defaults.run_log_dir), runId);
  await fs.mkdir(runLogDir, { recursive: true });
  const logPath = path.join(runLogDir, "output.log");
  const logBody = [
    `# LOA Agent Run ${runId}`,
    `tool=${input.tool} subscription=${input.subscription} model=${model.id} protocol=${protocol}`,
    `cwd=${resolvedCwd} exitCode=${String(exitCode)} timedOut=${String(timedOut)}`,
    "",
    "=== STDOUT ===",
    stdout,
    "",
    "=== STDERR ===",
    stderr,
  ].join("\n");
  await fs.writeFile(logPath, logBody, "utf8");

  const parsed = adapter.parseOutput(stdout, stderr);
  const summary = truncateSummary(parsed.summary, deps.config.defaults.max_output_chars);
  const status: InvokeAgentResult["status"] = timedOut
    ? "timed_out"
    : exitCode === 0
      ? "succeeded"
      : "failed";

  return {
    runId,
    tool: input.tool,
    subscription: input.subscription,
    model: model.id,
    protocol,
    status,
    exitCode,
    durationMs: Date.now() - startedAt,
    summary,
    changedFiles,
    usage: { ...grant.stats },
    logPath,
  };
}

function spawnWithTimeout(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number
): Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let timedOut = false;
    let settled = false;

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!settled) {
          child.kill("SIGKILL");
        }
      }, 5000).unref();
    }, timeoutMs);

    child.once("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.once("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        exitCode: code,
        timedOut,
      });
    });
  });
}
