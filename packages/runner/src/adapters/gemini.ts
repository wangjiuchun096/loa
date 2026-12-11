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

const GEMINI_FALLBACK_PATHS = [
  "~/.local/bin/gemini",
  "~/.npm-global/bin/gemini",
  "/opt/homebrew/bin/gemini",
  "/usr/local/bin/gemini",
];

export class GeminiAdapter implements ToolAdapter {
  readonly id = "gemini";

  supportedProtocols(): WireProtocol[] {
    return ["openai"];
  }

  async detect(configuredBinary?: string): Promise<ToolDetectionResult> {
    const binaryPath = await findExecutable("gemini", configuredBinary, GEMINI_FALLBACK_PATHS);
    if (!binaryPath) {
      return {
        id: this.id,
        installed: false,
        supportedProtocols: this.supportedProtocols(),
        error: "gemini binary not found in PATH or standard locations",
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
    const geminiDir = path.join(spec.tempDir, "gemini-home");
    await fs.mkdir(geminiDir, { recursive: true, mode: 0o700 });
    const tempConfigPath = path.join(geminiDir, ".env");

    const envLines = [
      `GOOGLE_GEMINI_BASE_URL=${spec.gatewayBaseUrl}`,
      `GEMINI_API_KEY=${spec.ephemeralToken}`,
      `GEMINI_MODEL=${spec.modelId}`,
      "",
    ];
    await fs.writeFile(tempConfigPath, envLines.join("\n"), {
      encoding: "utf8",
      mode: 0o600,
    });

    let effectivePrompt = spec.prompt;
    if (spec.extraFiles && spec.extraFiles.length > 0) {
      const filesList = spec.extraFiles.map((f) => `- ${f}`).join("\n");
      effectivePrompt = `${spec.prompt}\n\nRelevant files:\n${filesList}`;
    }

    const args = ["-m", spec.modelId, "--output-format", "json"];
    if (spec.permissionMode === "full_auto") {
      args.push("--yolo");
    }
    args.push("-p", effectivePrompt);

    return {
      command: binaryPath,
      args,
      env: {
        GOOGLE_GEMINI_BASE_URL: spec.gatewayBaseUrl,
        GEMINI_API_KEY: spec.ephemeralToken,
        GEMINI_MODEL: spec.modelId,
      },
      tempConfigPath,
    };
  }

  parseOutput(stdout: string, stderr: string): ParsedAgentOutput {
    const trimmed = stdout.trim();
    if (trimmed.length > 0) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (typeof parsed["response"] === "string" && parsed["response"].trim().length > 0) {
          return { summary: parsed["response"].trim(), structuredEvents: 1 };
        }
        if (typeof parsed["text"] === "string" && parsed["text"].trim().length > 0) {
          return { summary: parsed["text"].trim(), structuredEvents: 1 };
        }
      } catch {
        // Fall back to raw output
      }
    }

    const fallback = (trimmed || stderr.trim()).trim();
    return {
      summary: fallback || "(no output produced)",
      structuredEvents: 0,
    };
  }
}
