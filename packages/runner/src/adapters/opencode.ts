import fs from "node:fs/promises";
import os from "node:os";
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

const OPENCODE_FALLBACK_PATHS = [
  "~/.local/bin/opencode",
  "/opt/homebrew/bin/opencode",
  "/usr/local/bin/opencode",
];

export class OpenCodeAdapter implements ToolAdapter {
  readonly id = "opencode";

  supportedProtocols(): WireProtocol[] {
    return ["openai", "anthropic"];
  }

  async detect(configuredBinary?: string): Promise<ToolDetectionResult> {
    const binaryPath = await findExecutable("opencode", configuredBinary, OPENCODE_FALLBACK_PATHS);
    if (!binaryPath) {
      return {
        id: this.id,
        installed: false,
        supportedProtocols: this.supportedProtocols(),
        error: "opencode binary not found in PATH or standard locations",
      };
    }

    const probeDir = path.join(os.tmpdir(), "loa-opencode-probe");
    const version = await probeBinaryVersion(binaryPath, ["--version"], {
      XDG_DATA_HOME: path.join(probeDir, "data"),
      XDG_CACHE_HOME: path.join(probeDir, "cache"),
      XDG_CONFIG_HOME: path.join(probeDir, "config"),
      XDG_STATE_HOME: path.join(probeDir, "state"),
    });

    return {
      id: this.id,
      installed: true,
      binaryPath,
      version,
      supportedProtocols: this.supportedProtocols(),
    };
  }

  async prepareCommand(spec: ToolInvocationSpec, binaryPath: string): Promise<PreparedCommand> {
    const tempConfigPath = path.join(spec.tempDir, "opencode.json");
    const npmPkg =
      spec.protocol === "anthropic" ? "@ai-sdk/anthropic" : "@ai-sdk/openai-compatible";

    const configContent = {
      $schema: "https://opencode.ai/config.json",
      provider: {
        loa: {
          name: "LOA Ephemeral",
          npm: npmPkg,
          options: {
            baseURL: spec.gatewayBaseUrl,
            apiKey: spec.ephemeralToken,
          },
          models: {
            [spec.modelId]: {
              name: spec.modelId,
            },
          },
        },
      },
    };

    await fs.writeFile(tempConfigPath, JSON.stringify(configContent, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });

    const args = [
      "run",
      "--standalone",
      "--archived",
      "--format",
      "json",
      "-m",
      `loa/${spec.modelId}`,
    ];

    if (spec.permissionMode !== "read_only") {
      args.push("--auto");
    }

    if (spec.extraFiles) {
      for (const file of spec.extraFiles) {
        args.push("-f", file);
      }
    }

    args.push(spec.prompt);

    return {
      command: binaryPath,
      args,
      env: {
        OPENCODE_CONFIG: tempConfigPath,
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
        const extracted = extractTextFromEvent(evt);
        if (extracted) {
          textParts.push(extracted);
        }
      } catch {
        // Non-JSON log line; keep fallback available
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

function extractTextFromEvent(evt: Record<string, unknown>): string | undefined {
  // OpenCode JSON stream events can carry text under part.text, text, message.content, or delta
  const part = evt["part"] as Record<string, unknown> | undefined;
  if (part && typeof part === "object") {
    if (part["type"] === "text" && typeof part["text"] === "string") {
      return part["text"];
    }
  }
  if (evt["type"] === "text" && typeof evt["text"] === "string") {
    return evt["text"];
  }
  if (typeof evt["content"] === "string") {
    return evt["content"];
  }
  return undefined;
}
