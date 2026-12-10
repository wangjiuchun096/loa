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

const CLAUDE_FALLBACK_PATHS = [
  "~/.local/bin/claude",
  "~/.claude/local/claude",
  "/opt/homebrew/bin/claude",
  "/usr/local/bin/claude",
];

const CLAUDE_UNSET_ENV = [
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_MODEL",
  "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_OPUS_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
];

export class ClaudeCodeAdapter implements ToolAdapter {
  readonly id = "claude";

  supportedProtocols(): WireProtocol[] {
    return ["anthropic"];
  }

  async detect(configuredBinary?: string): Promise<ToolDetectionResult> {
    const binaryPath = await findExecutable("claude", configuredBinary, CLAUDE_FALLBACK_PATHS);
    if (!binaryPath) {
      return {
        id: this.id,
        installed: false,
        supportedProtocols: this.supportedProtocols(),
        error: "claude binary not found in PATH or standard locations",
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
    const claudeConfigDir = path.join(spec.tempDir, "claude-config");
    await fs.mkdir(claudeConfigDir, { recursive: true, mode: 0o700 });

    const tempConfigPath = path.join(spec.tempDir, "claude-settings.json");
    const isolatedSettings = {
      env: {
        ANTHROPIC_BASE_URL: spec.gatewayBaseUrl,
        ANTHROPIC_API_KEY: spec.ephemeralToken,
      },
    };
    await fs.writeFile(tempConfigPath, JSON.stringify(isolatedSettings, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });

    let effectivePrompt = spec.prompt;
    if (spec.extraFiles && spec.extraFiles.length > 0) {
      const filesList = spec.extraFiles.map((f) => `- ${f}`).join("\n");
      effectivePrompt = `${spec.prompt}\n\nRelevant files:\n${filesList}`;
    }

    const args = [
      "--bare",
      "-p",
      "--no-session-persistence",
      "--output-format",
      "json",
      "--model",
      spec.modelId,
      "--settings",
      tempConfigPath,
      "--permission-prompts",
      "none",
    ];

    if (spec.permissionMode === "full_auto") {
      args.push("--permission-mode", "bypassPermissions", "--allow-dangerously-skip-permissions");
    } else if (spec.permissionMode === "workspace_write") {
      args.push("--permission-mode", "acceptEdits");
    } else {
      args.push("--permission-mode", "plan");
    }

    args.push("--", effectivePrompt);

    return {
      command: binaryPath,
      args,
      env: {
        ANTHROPIC_BASE_URL: spec.gatewayBaseUrl,
        ANTHROPIC_API_KEY: spec.ephemeralToken,
        CLAUDE_CONFIG_DIR: claudeConfigDir,
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
        DISABLE_TELEMETRY: "1",
      },
      unsetEnv: CLAUDE_UNSET_ENV,
      tempConfigPath,
    };
  }

  parseOutput(stdout: string, stderr: string): ParsedAgentOutput {
    const trimmed = stdout.trim();
    if (trimmed.length > 0) {
      // Single JSON result from `--output-format json`
      try {
        const single = JSON.parse(trimmed) as Record<string, unknown>;
        const extracted = extractClaudeEventText(single);
        if (extracted) {
          return { summary: extracted.trim(), structuredEvents: 1 };
        }
      } catch {
        // Fall through to JSONL parsing
      }

      // JSONL stream-json fallback
      const textParts: string[] = [];
      let structuredEvents = 0;
      for (const rawLine of trimmed.split("\n")) {
        const line = rawLine.trim();
        if (!line) continue;
        try {
          const evt = JSON.parse(line) as Record<string, unknown>;
          structuredEvents += 1;
          const extracted = extractClaudeEventText(evt);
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
    }

    const fallback = (trimmed || stderr.trim()).trim();
    return {
      summary: fallback || "(no output produced)",
      structuredEvents: 0,
    };
  }
}

function extractClaudeEventText(evt: Record<string, unknown>): string | undefined {
  if (evt["type"] === "result") {
    if (typeof evt["result"] === "string" && evt["result"].trim().length > 0) {
      return evt["result"];
    }
    if (Array.isArray(evt["errors"]) && evt["errors"].length > 0) {
      return evt["errors"].map(String).join("\n");
    }
  }

  if (evt["type"] === "assistant") {
    const msg = evt["message"] as Record<string, unknown> | undefined;
    const content = msg?.["content"];
    if (typeof content === "string" && content.length > 0) {
      return content;
    }
    if (Array.isArray(content)) {
      const texts = content
        .filter((b) => typeof b === "object" && b && (b as { type?: string }).type === "text")
        .map((b) => String((b as { text?: unknown }).text ?? ""))
        .filter(Boolean);
      if (texts.length > 0) return texts.join("\n");
    }
  }

  return undefined;
}
