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

const KIMI_FALLBACK_PATHS = [
  "~/.kimi-code/bin/kimi",
  "~/.local/bin/kimi",
  "~/.local/share/uv/tools/kimi-cli/bin/kimi",
  "/opt/homebrew/bin/kimi",
  "/usr/local/bin/kimi",
];

function tomlString(value: string): string {
  return JSON.stringify(value);
}

export class KimiAdapter implements ToolAdapter {
  readonly id = "kimi";

  supportedProtocols(): WireProtocol[] {
    return ["openai", "anthropic"];
  }

  async detect(configuredBinary?: string): Promise<ToolDetectionResult> {
    const binaryPath = await findExecutable("kimi", configuredBinary, KIMI_FALLBACK_PATHS);
    if (!binaryPath) {
      return {
        id: this.id,
        installed: false,
        supportedProtocols: this.supportedProtocols(),
        error: "kimi binary not found in PATH or ~/.kimi-code/bin/kimi",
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
    const kimiHomeDir = path.join(spec.tempDir, "kimi-home");
    await fs.mkdir(kimiHomeDir, { recursive: true, mode: 0o700 });
    const tempConfigPath = path.join(kimiHomeDir, "config.toml");
    const providerType = spec.protocol === "anthropic" ? "anthropic" : "openai_legacy";
    const maxContextSize = spec.contextWindow ?? 200000;

    const tomlLines = [
      'default_model = "loa_target"',
      "",
      "[providers.loa]",
      `type = ${tomlString(providerType)}`,
      `base_url = ${tomlString(spec.gatewayBaseUrl)}`,
      `api_key = ${tomlString(spec.ephemeralToken)}`,
      "",
      "[models.loa_target]",
      'provider = "loa"',
      `model = ${tomlString(spec.modelId)}`,
      `max_context_size = ${maxContextSize}`,
      "",
    ];

    await fs.writeFile(tempConfigPath, tomlLines.join("\n"), {
      encoding: "utf8",
      mode: 0o600,
    });

    let effectivePrompt = spec.prompt;
    if (spec.extraFiles && spec.extraFiles.length > 0) {
      const filesList = spec.extraFiles.map((f) => `- ${f}`).join("\n");
      effectivePrompt = `${spec.prompt}\n\nRelevant files:\n${filesList}`;
    }

    const args = ["-m", "loa_target", "--output-format", "stream-json"];
    if (spec.permissionMode === "full_auto") {
      args.push("--auto");
    } else if (spec.permissionMode === "workspace_write") {
      args.push("--yolo");
    } else {
      args.push("--plan");
    }
    args.push("-p", effectivePrompt);

    return {
      command: binaryPath,
      args,
      env: {
        KIMI_CODE_HOME: kimiHomeDir,
        KIMI_DISABLE_TELEMETRY: "1",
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
        const extracted = extractKimiText(evt);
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

function extractKimiText(evt: Record<string, unknown>): string | undefined {
  if (evt["role"] === "assistant") {
    const content = evt["content"];
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      const texts = content
        .filter((b) => typeof b === "object" && b && (b as { type?: string }).type === "text")
        .map((b) => String((b as { text?: unknown }).text ?? ""))
        .filter(Boolean);
      if (texts.length > 0) return texts.join("\n");
    }
  }
  if (typeof evt["text"] === "string") {
    return evt["text"];
  }
  return undefined;
}
