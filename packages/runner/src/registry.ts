import type { LoaConfig } from "@loa-ai/core";
import { OpenCodeAdapter } from "./adapters/opencode.js";
import { KimiAdapter } from "./adapters/kimi.js";
import { ClaudeCodeAdapter } from "./adapters/claude.js";
import { CodexAdapter } from "./adapters/codex.js";
import { GeminiAdapter } from "./adapters/gemini.js";
import type { ToolAdapter, ToolDetectionResult } from "./types.js";

export class ToolRegistry {
  private readonly adapters = new Map<string, ToolAdapter>();

  constructor(initialAdapters?: ToolAdapter[]) {
    const defaults = initialAdapters ?? [
      new ClaudeCodeAdapter(),
      new CodexAdapter(),
      new OpenCodeAdapter(),
      new GeminiAdapter(),
      new KimiAdapter(),
    ];
    for (const adapter of defaults) {
      this.register(adapter);
    }
  }

  register(adapter: ToolAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): ToolAdapter | undefined {
    return this.adapters.get(id);
  }

  listIds(): string[] {
    return Array.from(this.adapters.keys());
  }

  async detectAll(config: LoaConfig): Promise<ToolDetectionResult[]> {
    const results: ToolDetectionResult[] = [];
    for (const [id, adapter] of this.adapters.entries()) {
      const toolCfg = config.tools[id];
      if (toolCfg && !toolCfg.enabled) {
        results.push({
          id,
          installed: false,
          supportedProtocols: adapter.supportedProtocols(),
          error: "disabled in config",
        });
        continue;
      }
      results.push(await adapter.detect(toolCfg?.binary));
    }
    return results;
  }
}
