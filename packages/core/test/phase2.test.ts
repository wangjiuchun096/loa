import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LOA_VERSION,
  LoaConfigSchema,
  UsageLedger,
  compareSemver,
  detectInstallMethod,
  generateDefaultConfigYaml,
  loadConfig,
  parseSemver,
  saveConfig,
} from "../src/index.js";

describe("@loa-ai/core Phase 2 (SQLite WAL, saveConfig, versioning/updater)", () => {
  it("stores usage records and agent runs in SQLite WAL and auto-imports legacy usage.jsonl", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-sqlite-test-"));
    try {
      // Seed a legacy usage.jsonl file in the same directory
      const legacyRecord = {
        id: "legacy-1",
        timestamp: "2026-12-09T12:00:00.000Z",
        runId: "r_legacy",
        kind: "model_direct",
        subscriptionId: "minimax-token-plan",
        modelId: "MiniMax-M3",
        protocol: "anthropic",
        status: "ok",
        latencyMs: 320,
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 150,
        generatedImages: 0,
      };
      await fs.writeFile(
        path.join(tmpDir, "usage.jsonl"),
        `${JSON.stringify(legacyRecord)}\n`,
        "utf8"
      );

      const dbPath = path.join(tmpDir, "loa.db");
      const ledger = new UsageLedger(dbPath);
      expect(ledger.backend).toBe("sqlite");

      // Legacy record should be imported automatically
      const initial = await ledger.readAll();
      expect(initial).toHaveLength(1);
      expect(initial[0]?.id).toBe("legacy-1");

      // Append a new static_proxy usage record
      await ledger.append({
        id: "new-2",
        timestamp: "2026-12-10T10:00:00.000Z",
        runId: "static_claude_1",
        kind: "static_proxy",
        subscriptionId: "minimax-token-plan",
        modelId: "MiniMax-M3",
        toolId: "claude",
        protocol: "anthropic",
        status: "ok",
        latencyMs: 410,
        inputTokens: 200,
        outputTokens: 100,
        totalTokens: 300,
        generatedImages: 0,
      });

      const summary = await ledger.summarize("minimax-token-plan");
      expect(summary["minimax-token-plan"]?.requests).toBe(2);
      expect(summary["minimax-token-plan"]?.totalTokens).toBe(450);

      // Record and query AgentRunRecord
      await ledger.recordAgentRun({
        runId: "agt_test01",
        timestamp: "2026-12-10T11:00:00.000Z",
        tool: "claude",
        subscription: "minimax-token-plan",
        model: "MiniMax-M3",
        protocol: "anthropic",
        upstreamProtocol: "anthropic",
        protocolTranslated: false,
        status: "succeeded",
        exitCode: 0,
        durationMs: 2500,
        cwd: "/tmp/demo",
        promptPreview: "Refactor auth",
        summary: "Done",
        changedFiles: ["src/auth.ts"],
        requests: 2,
        inputTokens: 300,
        outputTokens: 120,
        totalTokens: 420,
        failovers: 0,
        autoSelected: true,
        routingScore: 88.5,
        logPath: "/tmp/demo/output.log",
      });

      const runs = await ledger.listAgentRuns({ limit: 10, tool: "claude" });
      expect(runs).toHaveLength(1);
      expect(runs[0]?.changedFiles).toEqual(["src/auth.ts"]);
      expect(runs[0]?.routingScore).toBe(88.5);

      const single = await ledger.getAgentRun("agt_test01");
      expect(single?.summary).toBe("Done");

      ledger.close();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("atomically saves YAML config with backup and reloads cleanly", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-savecfg-"));
    try {
      const cfgPath = path.join(tmpDir, "config.yaml");
      await fs.writeFile(cfgPath, generateDefaultConfigYaml(), "utf8");

      const { config } = await loadConfig(cfgPath);
      config.daemon.port = 4999;
      config.primary_tool.transport = "http";

      const saved = await saveConfig(config, cfgPath);
      expect(saved.backupPath).toBeDefined();

      const reloaded = await loadConfig(cfgPath);
      expect(reloaded.config.daemon.port).toBe(4999);
      expect(reloaded.config.primary_tool.transport).toBe("http");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("compares SemVer versions accurately and detects install methods", () => {
    expect(parseSemver(LOA_VERSION)).not.toBeNull();
    expect(compareSemver("0.2.1", "0.2.0")).toBeGreaterThan(0);
    expect(compareSemver("0.2.0", "0.2.0-beta.1")).toBeGreaterThan(0);
    expect(compareSemver("1.0.0", "0.9.9")).toBeGreaterThan(0);
    expect(compareSemver("0.2.0", "0.2.0")).toBe(0);

    expect(
      detectInstallMethod("/Applications/LOA.app/Contents/MacOS/loa-engine").installMethod
    ).toBe("desktop_app");
    expect(detectInstallMethod("/opt/homebrew/Cellar/loa/0.2.0/libexec/bin/loa.mjs").installMethod).toBe(
      "homebrew"
    );
    expect(detectInstallMethod("/usr/local/lib/node_modules/@loa-ai/cli/bin/loa.mjs").installMethod).toBe(
      "npm_global"
    );
    expect(detectInstallMethod("/Users/dev/ai-hub/packages/cli/dist/bin.js").installMethod).toBe(
      "source_checkout"
    );

    const parsed = LoaConfigSchema.parse({});
    expect(parsed.daemon.port).toBe(4318);
  });
});
