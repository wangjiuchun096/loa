import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DefaultSecretResolver, LoaConfigSchema } from "@loa-ai/core";
import { StaticRouteRegistry } from "@loa-ai/gateway";
import {
  ToolRegistry,
  applyStaticProfile,
  inspectToolConfigPreview,
  restoreStaticProfile,
} from "../src/index.js";

describe("@loa-ai/runner static profile switching (cc-switch)", () => {
  it("applies gateway-mode static profile to claude/opencode/kimi with backup, hides real keys, and restores cleanly", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-switch-test-"));
    try {
      const claudePath = path.join(tmpDir, "claude-settings.json");
      const opencodePath = path.join(tmpDir, "opencode.json");
      const kimiPath = path.join(tmpDir, "kimi-config.toml");
      const statePath = path.join(tmpDir, "static-profiles.json");
      const backupsDir = path.join(tmpDir, "backups");

      const originalClaude = JSON.stringify({ theme: "dark", env: { EXISTING_VAR: "keep-me" } }, null, 2);
      await fs.writeFile(claudePath, originalClaude, "utf8");

      const config = LoaConfigSchema.parse({
        version: 1,
        daemon: { host: "127.0.0.1", port: 4318, static_routes_enabled: true },
        subscriptions: {
          "minimax-token-plan": {
            display_name: "MiniMax Token Plan",
            provider_type: "minimax",
            auth: { secret_ref: "env:MM_SECRET" },
            endpoints: {
              anthropic: "https://api.minimaxi.com/anthropic",
              openai: "https://api.minimaxi.com/v1",
            },
            models: [
              {
                id: "MiniMax-M3",
                capabilities: ["text", "coding"],
                preferred_protocol: "anthropic",
              },
            ],
          },
        },
      });

      const secretResolver = new DefaultSecretResolver({ MM_SECRET: "sk-real-super-secret-key" });
      const toolRegistry = new ToolRegistry();
      const staticRoutes = new StaticRouteRegistry();

      // 1. Apply to claude (existing file -> backed up, merged, real secret NEVER written)
      const claudeRes = await applyStaticProfile(
        {
          toolId: "claude",
          subscriptionId: "minimax-token-plan",
          modelId: "MiniMax-M3",
          mode: "gateway",
          configTargetOverrides: { claude: claudePath },
          stateFilePath: statePath,
          backupsDir,
        },
        { config, secretResolver, toolRegistry, staticRoutes }
      );

      expect(claudeRes.entry.backupPath).toBeDefined();
      expect(claudeRes.entry.staticToken).toMatch(/^loa_st_/);
      expect(staticRoutes.count).toBe(1);

      const writtenClaude = await fs.readFile(claudePath, "utf8");
      expect(writtenClaude).not.toContain("sk-real-super-secret-key");
      const claudeJson = JSON.parse(writtenClaude) as {
        theme: string;
        env: Record<string, string>;
      };
      expect(claudeJson.theme).toBe("dark");
      expect(claudeJson.env["EXISTING_VAR"]).toBe("keep-me");
      expect(claudeJson.env["ANTHROPIC_BASE_URL"]).toBe("http://127.0.0.1:4318/s/claude/anthropic");
      expect(claudeJson.env["ANTHROPIC_API_KEY"]).toBe(claudeRes.entry.staticToken);

      // 2. Apply to opencode (new file -> deleted on restore)
      const ocRes = await applyStaticProfile(
        {
          toolId: "opencode",
          subscriptionId: "minimax-token-plan",
          modelId: "MiniMax-M3",
          mode: "gateway",
          configTargetOverrides: { opencode: opencodePath },
          stateFilePath: statePath,
          backupsDir,
        },
        { config, secretResolver, toolRegistry, staticRoutes }
      );
      const writtenOc = await fs.readFile(opencodePath, "utf8");
      expect(writtenOc).not.toContain("sk-real-super-secret-key");
      expect(writtenOc).toContain("http://127.0.0.1:4318/s/opencode/anthropic");
      expect(ocRes.entry.existedBeforeSwitch).toBe(false);

      // 3. Apply to kimi (TOML format)
      await applyStaticProfile(
        {
          toolId: "kimi",
          subscriptionId: "minimax-token-plan",
          modelId: "MiniMax-M3",
          mode: "gateway",
          configTargetOverrides: { kimi: kimiPath },
          stateFilePath: statePath,
          backupsDir,
        },
        { config, secretResolver, toolRegistry, staticRoutes }
      );
      const writtenKimi = await fs.readFile(kimiPath, "utf8");
      expect(writtenKimi).toContain('default_model = "loa_static"');
      expect(writtenKimi).not.toContain("sk-real-super-secret-key");

      // 4. Restore claude -> exact original file restored
      const restoredClaude = await restoreStaticProfile("claude", {
        stateFilePath: statePath,
        config,
        staticRoutes,
      });
      expect(restoredClaude.restoredFromBackup).toBeDefined();
      expect(await fs.readFile(claudePath, "utf8")).toBe(originalClaude);

      // 5. Restore opencode -> newly created file removed
      const restoredOc = await restoreStaticProfile("opencode", {
        stateFilePath: statePath,
        config,
        staticRoutes,
      });
      expect(restoredOc.removedCreatedFile).toBe(true);
      await expect(fs.access(opencodePath)).rejects.toThrow();

      // 6. Apply & restore Codex CLI (config.toml + companion auth.json) & Gemini CLI (.env + settings.json)
      const codexDir = path.join(tmpDir, "codex-home");
      const codexConfigPath = path.join(codexDir, "config.toml");
      const codexAuthPath = path.join(codexDir, "auth.json");
      await fs.mkdir(codexDir, { recursive: true });
      await fs.writeFile(codexAuthPath, JSON.stringify({ EXISTING_TOKEN: "keep" }, null, 2), "utf8");

      const codexRes = await applyStaticProfile(
        {
          toolId: "codex",
          subscriptionId: "minimax-token-plan",
          modelId: "MiniMax-M3",
          mode: "gateway",
          configTargetOverrides: { codex: codexConfigPath },
          stateFilePath: statePath,
          backupsDir,
        },
        { config, secretResolver, toolRegistry, staticRoutes }
      );
      expect(codexRes.entry.extraFiles?.length).toBe(1);
      const writtenCodexToml = await fs.readFile(codexConfigPath, "utf8");
      expect(writtenCodexToml).toContain('model_provider = "loa"');
      expect(writtenCodexToml).toContain("http://127.0.0.1:4318/s/codex/openai");
      const writtenCodexAuth = JSON.parse(await fs.readFile(codexAuthPath, "utf8")) as Record<string, string>;
      expect(writtenCodexAuth["EXISTING_TOKEN"]).toBe("keep");
      expect(writtenCodexAuth["OPENAI_API_KEY"]).toBe(codexRes.entry.staticToken);

      // Preview masks sensitive keys
      const codexPreview = await inspectToolConfigPreview("codex", codexConfigPath);
      expect(codexPreview.files.length).toBe(2);
      expect(codexPreview.files[1]?.content).not.toContain(codexRes.entry.staticToken!);
      expect(codexPreview.files[1]?.content).toContain("••••");

      await restoreStaticProfile("codex", { stateFilePath: statePath, config, staticRoutes });
      await expect(fs.access(codexConfigPath)).rejects.toThrow();
      const restoredCodexAuth = JSON.parse(await fs.readFile(codexAuthPath, "utf8")) as Record<string, string>;
      expect(restoredCodexAuth["OPENAI_API_KEY"]).toBeUndefined();
      expect(restoredCodexAuth["EXISTING_TOKEN"]).toBe("keep");

      const geminiDir = path.join(tmpDir, "gemini-home");
      const geminiEnvPath = path.join(geminiDir, ".env");
      await applyStaticProfile(
        {
          toolId: "gemini",
          subscriptionId: "minimax-token-plan",
          modelId: "MiniMax-M3",
          mode: "gateway",
          configTargetOverrides: { gemini: geminiEnvPath },
          stateFilePath: statePath,
          backupsDir,
        },
        { config, secretResolver, toolRegistry, staticRoutes }
      );
      const writtenGeminiEnv = await fs.readFile(geminiEnvPath, "utf8");
      expect(writtenGeminiEnv).toContain("GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:4318/s/gemini/openai");
      expect(writtenGeminiEnv).toContain("GEMINI_MODEL=MiniMax-M3");
      await restoreStaticProfile("gemini", { stateFilePath: statePath, config, staticRoutes });
      await expect(fs.access(geminiEnvPath)).rejects.toThrow();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
