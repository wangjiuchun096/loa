import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  UsageLedger,
  expandHome,
  isAutoSelector,
  isPathWithinRoots,
  resolveModel,
  resolveProtocolPlan,
  selectOptimalRoute,
  type Capability,
  type LoaConfig,
  type PermissionMode,
  type SecretResolver,
  type SubscriptionConfig,
  type WireProtocol,
} from "@loa-ai/core";
import type { LocalGatewayServer, UpstreamRouteTarget } from "@loa-ai/gateway";
import type { ToolRegistry } from "./registry.js";

const execFileAsync = promisify(execFile);

export interface InvokeAgentInput {
  tool: string;
  subscription: string;
  model?: string;
  capability?: Capability;
  prompt: string;
  cwd: string;
  permissionMode?: PermissionMode;
  timeoutSec?: number;
  extraFiles?: string[];
  enableFailover?: boolean;
}

export interface InvokeAgentResult {
  runId: string;
  tool: string;
  subscription: string;
  model: string;
  protocol: WireProtocol;
  upstreamProtocol: WireProtocol;
  protocolTranslated: boolean;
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
    failovers: number;
  };
  routing?: {
    autoSelected: boolean;
    score?: number;
    reasons?: string[];
    fallbackCount: number;
    failovers: number;
    effectiveSubscription?: string;
    effectiveModel?: string;
  };
  logPath: string;
}

export interface InvokeAgentDeps {
  config: LoaConfig;
  secretResolver: SecretResolver;
  gateway: LocalGatewayServer;
  toolRegistry: ToolRegistry;
  ledger?: UsageLedger;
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

function getEndpointForProtocol(sub: SubscriptionConfig, protocol: WireProtocol): string | undefined {
  return protocol === "anthropic" ? sub.endpoints.anthropic : sub.endpoints.openai;
}

function buildChildEnv(
  extraEnv: Record<string, string>,
  unsetEnv?: string[]
): NodeJS.ProcessEnv {
  const merged: NodeJS.ProcessEnv = { ...process.env };
  if (unsetEnv) {
    for (const key of unsetEnv) {
      delete merged[key];
    }
  }
  return { ...merged, ...extraEnv };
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

  const useAuto = isAutoSelector(input.subscription) || isAutoSelector(input.model);
  let resolvedSubId: string;
  let resolvedModelId: string;
  let routingScore: number | undefined;
  let routingReasons: string[] | undefined;
  let fallbackTargets: UpstreamRouteTarget[] = [];
  let clientProtocol: WireProtocol;
  let upstreamProtocol: WireProtocol;
  let protocolTranslated: boolean;
  let sub: SubscriptionConfig;
  let contextWindow: number | undefined;

  if (useAuto) {
    const ledger = deps.ledger ?? new UsageLedger();
    const decision = await selectOptimalRoute(deps.config, deps.secretResolver, ledger, {
      capability: input.capability ?? "coding",
      subscription: input.subscription,
      model: input.model,
      toolSupportedProtocols: adapter.supportedProtocols(),
      toolPreferredProtocol: toolCfg?.preferred_protocol,
    });

    resolvedSubId = decision.selected.subscriptionId;
    resolvedModelId = decision.selected.modelId;
    routingScore = decision.selected.score;
    routingReasons = decision.selected.reasons;

    const selectedSub = deps.config.subscriptions[resolvedSubId];
    if (!selectedSub) {
      throw new Error(`Selected subscription "${resolvedSubId}" not found in config.`);
    }
    sub = selectedSub;
    const selectedModel = resolveModel(sub, resolvedModelId);
    if (!selectedModel) {
      throw new Error(`Selected model "${resolvedModelId}" not found under "${resolvedSubId}".`);
    }
    contextWindow = selectedModel.context_window;

    const plan =
      decision.selected.protocolPlan ??
      resolveProtocolPlan(sub, selectedModel, adapter.supportedProtocols(), toolCfg?.preferred_protocol);
    if (!plan) {
      throw new Error(
        `No compatible wire protocol between subscription "${resolvedSubId}" and tool "${input.tool}".`
      );
    }
    clientProtocol = plan.clientProtocol;
    upstreamProtocol = plan.upstreamProtocol;
    protocolTranslated = plan.translated;

    if (input.enableFailover !== false) {
      for (const fb of decision.fallbacks) {
        const fbSub = deps.config.subscriptions[fb.subscriptionId];
        if (!fbSub) continue;
        const fbModel = resolveModel(fbSub, fb.modelId);
        if (!fbModel) continue;
        // Prefer same protocol as client if available on fallback, otherwise translate
        const fbUpstreamProtocol: WireProtocol | undefined = getEndpointForProtocol(
          fbSub,
          clientProtocol
        )
          ? clientProtocol
          : fbSub.endpoints.openai
            ? "openai"
            : fbSub.endpoints.anthropic
              ? "anthropic"
              : undefined;
        if (!fbUpstreamProtocol) continue;
        const fbBaseUrl = getEndpointForProtocol(fbSub, fbUpstreamProtocol);
        if (!fbBaseUrl) continue;
        fallbackTargets.push({
          subscriptionId: fb.subscriptionId,
          modelId: fbModel.id,
          upstreamProtocol: fbUpstreamProtocol,
          upstreamBaseUrl: fbBaseUrl,
          secretRef: fbSub.auth.secret_ref,
        });
      }
    }
  } else {
    resolvedSubId = input.subscription;
    const foundSub = deps.config.subscriptions[resolvedSubId];
    if (!foundSub) {
      throw new Error(
        `Unknown subscription "${resolvedSubId}". Available: ${Object.keys(deps.config.subscriptions).join(", ") || "(none)"}`
      );
    }
    if (!foundSub.enabled) {
      throw new Error(`Subscription "${resolvedSubId}" is disabled.`);
    }
    sub = foundSub;

    const model = resolveModel(sub, input.model!);
    if (!model) {
      const names = sub.models.map((m) => (m.alias ? `${m.id} (${m.alias})` : m.id)).join(", ");
      throw new Error(
        `Model "${input.model}" not found under "${resolvedSubId}". Available: ${names}`
      );
    }
    resolvedModelId = model.id;
    contextWindow = model.context_window;

    const plan = resolveProtocolPlan(
      sub,
      model,
      adapter.supportedProtocols(),
      toolCfg?.preferred_protocol
    );
    if (!plan) {
      throw new Error(
        `No compatible wire protocol between subscription "${resolvedSubId}" and tool "${input.tool}".`
      );
    }
    clientProtocol = plan.clientProtocol;
    upstreamProtocol = plan.upstreamProtocol;
    protocolTranslated = plan.translated;
  }

  const upstreamBaseUrl = getEndpointForProtocol(sub, upstreamProtocol);
  if (!upstreamBaseUrl) {
    throw new Error(
      `Subscription "${resolvedSubId}" is missing "${upstreamProtocol}" endpoint URL.`
    );
  }

  // Fail fast if primary subscription credential cannot be resolved before spawning child CLI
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
    subscriptionId: resolvedSubId,
    modelId: resolvedModelId,
    toolId: input.tool,
    allowedProtocol: clientProtocol,
    upstreamProtocol,
    upstreamBaseUrl,
    secretRef: sub.auth.secret_ref,
    fallbackTargets,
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
        modelId: resolvedModelId,
        contextWindow,
        permissionMode,
        gatewayBaseUrl: deps.gateway.getRouteBaseUrl(clientProtocol),
        ephemeralToken: grant.token,
        protocol: clientProtocol,
        tempDir,
        extraFiles: input.extraFiles,
      },
      detection.binaryPath
    );

    const runResult = await spawnWithTimeout(
      prepared.command,
      prepared.args,
      resolvedCwd,
      buildChildEnv(prepared.env, prepared.unsetEnv),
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
    `tool=${input.tool} subscription=${resolvedSubId} model=${resolvedModelId} protocol=${clientProtocol}${
      protocolTranslated ? `->${upstreamProtocol}` : ""
    }`,
    `cwd=${resolvedCwd} exitCode=${String(exitCode)} timedOut=${String(timedOut)} failovers=${grant.stats.failovers}`,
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

  const result: InvokeAgentResult = {
    runId,
    tool: input.tool,
    subscription: grant.stats.lastSubscriptionId ?? resolvedSubId,
    model: grant.stats.lastModelId ?? resolvedModelId,
    protocol: clientProtocol,
    upstreamProtocol,
    protocolTranslated,
    status,
    exitCode,
    durationMs: Date.now() - startedAt,
    summary,
    changedFiles,
    usage: {
      requests: grant.stats.requests,
      inputTokens: grant.stats.inputTokens,
      outputTokens: grant.stats.outputTokens,
      totalTokens: grant.stats.totalTokens,
      failovers: grant.stats.failovers,
    },
    logPath,
  };

  if (useAuto || grant.stats.failovers > 0) {
    result.routing = {
      autoSelected: useAuto,
      score: routingScore,
      reasons: routingReasons,
      fallbackCount: fallbackTargets.length,
      failovers: grant.stats.failovers,
      effectiveSubscription: grant.stats.lastSubscriptionId ?? resolvedSubId,
      effectiveModel: grant.stats.lastModelId ?? resolvedModelId,
    };
  }

  try {
    const ledgerToRecord = deps.ledger ?? new UsageLedger();
    await ledgerToRecord.recordAgentRun({
      runId: result.runId,
      timestamp: new Date(startedAt).toISOString(),
      tool: result.tool,
      subscription: result.subscription,
      model: result.model,
      protocol: result.protocol,
      upstreamProtocol: result.upstreamProtocol,
      protocolTranslated: result.protocolTranslated,
      status: result.status,
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      cwd: resolvedCwd,
      promptPreview: input.prompt.slice(0, 240),
      summary: result.summary,
      changedFiles: result.changedFiles,
      requests: result.usage.requests,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      totalTokens: result.usage.totalTokens,
      failovers: result.usage.failovers,
      autoSelected: useAuto,
      routingScore,
      logPath: result.logPath,
    });
  } catch {
    // Recording run metadata must not fail an otherwise completed agent run
  }

  return result;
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
