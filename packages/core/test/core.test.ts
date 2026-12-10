import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DefaultSecretResolver,
  UsageLedger,
  generateDefaultConfigYaml,
  isPathWithinRoots,
  loadConfig,
  negotiateWireProtocol,
  resolveModel,
} from "../src/index.js";

describe("@loa-ai/core", () => {
  it("loads and validates the default generated config YAML", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-core-test-"));
    const cfgPath = path.join(tmpDir, "config.yaml");
    try {
      await fs.writeFile(cfgPath, generateDefaultConfigYaml(), "utf8");
      const { config } = await loadConfig(cfgPath);

      expect(config.version).toBe(1);
      expect(config.subscriptions["minimax-token-plan"]).toBeDefined();
      expect(config.subscriptions["volc-agent-plan"]).toBeDefined();

      const mmSub = config.subscriptions["minimax-token-plan"]!;
      expect(resolveModel(mmSub, "minimax-m3")?.id).toBe("MiniMax-M3");
      expect(negotiateWireProtocol(mmSub, mmSub.models[0]!, ["openai", "anthropic"], "openai")).toBe(
        "anthropic"
      );

      const volcSub = config.subscriptions["volc-agent-plan"]!;
      expect(resolveModel(volcSub, "seedream-5")?.id).toBe("doubao-seedream-5.0-pro");
      expect(
        negotiateWireProtocol(volcSub, volcSub.models[0]!, ["openai", "anthropic"], "anthropic")
      ).toBe("openai");
      expect(config.primary_tool.mcp_config_path).toBe("~/.gemini/config/mcp_config.json");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces allowed_cwd_roots and rejects path traversal", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "loa-root-"));
    const child = path.join(root, "subproject");
    await fs.mkdir(child, { recursive: true });
    try {
      expect(isPathWithinRoots(child, [root])).toBe(true);
      expect(isPathWithinRoots(root, [root])).toBe(true);
      expect(isPathWithinRoots(path.join(root, "..", "outside"), [root])).toBe(false);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("resolves env secrets and rejects plaintext keys", async () => {
    const resolver = new DefaultSecretResolver({ MY_TEST_KEY: "sk-secret-123" });
    expect(await resolver.resolve("env:MY_TEST_KEY")).toBe("sk-secret-123");

    const okCheck = await resolver.check("env:MY_TEST_KEY");
    expect(okCheck.available).toBe(true);

    const missingCheck = await resolver.check("env:MISSING_KEY");
    expect(missingCheck.available).toBe(false);

    await expect(resolver.resolve("sk-plaintext-not-allowed")).rejects.toThrow(/Unsupported secret_ref/);
  });

  it("appends and summarizes local usage ledger", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-ledger-"));
    const ledger = new UsageLedger(path.join(tmpDir, "usage.jsonl"));
    try {
      await ledger.append({
        id: "1",
        timestamp: "2026-12-10T10:00:00.000Z",
        runId: "r1",
        kind: "model_direct",
        subscriptionId: "volc-agent-plan",
        modelId: "doubao-seedream-5-0-260128",
        protocol: "volc_image",
        status: "ok",
        latencyMs: 1200,
        inputTokens: 50,
        outputTokens: 1000,
        totalTokens: 1050,
        generatedImages: 1,
      });
      await ledger.append({
        id: "2",
        timestamp: "2026-12-10T10:05:00.000Z",
        runId: "r2",
        kind: "agent_proxy",
        subscriptionId: "volc-agent-plan",
        modelId: "doubao-seed-2-0-code",
        toolId: "opencode",
        protocol: "openai",
        status: "ok",
        latencyMs: 500,
        inputTokens: 200,
        outputTokens: 300,
        totalTokens: 500,
        generatedImages: 0,
      });

      const summary = await ledger.summarize();
      expect(summary["volc-agent-plan"]?.requests).toBe(2);
      expect(summary["volc-agent-plan"]?.totalTokens).toBe(1550);
      expect(summary["volc-agent-plan"]?.generatedImages).toBe(1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
