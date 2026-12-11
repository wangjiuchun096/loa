import fs from "node:fs/promises";
import path from "node:path";
import type { WireProtocol } from "@loa-ai/core";
import { findExecutable, probeBinaryVersion } from "../detect.js";
import type {
  ParsedAgentOutput,
  PreparedCommand,
  ToolAdapter,
  ToolDetectionResult,
  ToolInvocationSpec,
} from "../types.js";

const CODEX_FALLBACK_PATHS = [
  "~/.local/bin/codex",
  "~/.npm-global/bin/codex",
  "/opt/homebrew/bin/codex",
  "/usr/local/bin/codex",
];

function tomlStr(v: string): string {
  return JSON.stringify(v);
}

export class CodexAdapter implements ToolAdapter {
  readonly id = "codex";

  supportedProtocols(): WireProtocol[] {
    return ["openai"];
  }

  async detect(configuredBinary?: string): Promise<ToolDetectionResult> {
    const binaryPath = await findExecutable("codex", configuredBinary, CODEX_FALLBACK_PATHS);
    if (!binaryPath) {
      return {
        id: this.id,
        installed: false,
        supportedProtocols: this.supportedProtocols(),
        error: "codex binary not found in PATH or standard locations",
      };
    }

    const version = await probeBinaryVersion(binaryPath, ["--version"]);
    return {
      id: this.id,
      installed: true,
      binaryPath,
      version,
      supportedProtocols: this.supportedProtocols(),
    };
  }

  async prepareCommand(spec: ToolInvocationSpec, binaryPath: string): Promise<PreparedCommand> {
    const codexHomeDir = path.join(spec.tempDir, "codex-home");
    await fs.mkdir(codexHomeDir, { recursive: true, mode: 0o700 });

    const tempConfigPath = path.join(codexHomeDir, "config.toml");
    const authPath = path.join(codexHomeDir, "auth.json");

    const tomlLines = [
      'model_provider = "loa"',
      `model = ${tomlStr(spec.modelId)}`,
      "",
      "[model_providers.loa]",
      'name = "LOA Ephemeral"',
      `base_url = ${tomlStr(spec.gatewayBaseUrl)}`,
      'wire_api = "chat"',
      "requires_openai_auth = true",
      "",
    ];
    await fs.writeFile(tempConfigPath, tomlLines.join("\n"), {
      encoding: "utf8",
      mode: 0o600,
    });
    await fs.writeFile(
      authPath,
      `${JSON.stringify({ OPENAI_API_KEY: spec.ephemeralToken }, null, 2)}\n`,
      { encoding: "utf8", mode: 0o600 }
    );

    let effectivePrompt = spec.prompt;
    if (spec.extraFiles && spec.extraFiles.length > 0) {
      const filesList = spec.extraFiles.map((f) => `- ${f}`).join("\n");
      effectivePrompt = `${spec.prompt}\n\nRelevant files:\n${filesList}`;
    }

    const args = ["exec", "--json", "--model", spec.modelId];
    if (spec.permissionMode === "full_auto") {
      args.push("--dangerously-bypass-approvals-and-sandbox");
    } else if (spec.permissionMode === "workspace_write") {
      args.push("--full-auto");
    } else {
      args.push("-s", "read-only");
    }
    args.push(effectivePrompt);

    return {
      command: binaryPath,
      args,
      env: {
        CODEX_HOME: codexHomeDir,
        OPENAI_API_KEY: spec.ephemeralToken,
      },
      tempConfigPath,
    };
  }

  parseOutput(stdout: string, stderr: string): ParsedAgentOutput {
    const textParts: string[] = [];
    let structuredEvents = 0;

    for (const rawLine of stdout.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const evt = JSON.parse(line) as Record<string, unknown>;
        structuredEvents += 1;
        const extracted = extractCodexText(evt);
        if (extracted) {
          textParts.push(extracted);
        }
      } catch {
        // Non-JSON line
      }
    }

    if (textParts.length > 0) {
      return {
        summary: textParts.join("\n").trim(),
        structuredEvents,
      };
    }

    const fallback = (stdout.trim() || stderr.trim()).trim();
    return {
      summary: fallback || "(no output produced)",
      structuredEvents,
    };
  }
}

function extractCodexText(evt: Record<string, unknown>): string | undefined {
  const item = evt["item"] as Record<string, unknown> | undefined;
  if (item && typeof item === "object") {
    if (typeof item["text"] === "string" && item["text"].trim().length > 0) {
      return item["text"];
    }
    if (typeof item["message"] === "string" && item["message"].trim().length > 0) {
      return item["message"];
    }
  }
  if (typeof evt["message"] === "string" && evt["message"].trim().length > 0) {
    return evt["message"];
  }
  if (typeof evt["text"] === "string" && evt["text"].trim().length > 0) {
    return evt["text"];
  }
  return undefined;
}
