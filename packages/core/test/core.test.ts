import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DefaultSecretResolver,
  LoaConfigSchema,
  UsageLedger,
  generateDefaultConfigYaml,
  isPathWithinRoots,
  loadConfig,
  negotiateWireProtocol,
  normalizeQuotaHealth,
  resolveModel,
  resolveProtocolPlan,
  selectOptimalRoute,
} from "../src/index.js";

describe("@loa-ai/core", () => {
  it("loads and validates the default generated config YAML with empty subscriptions", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-core-test-"));
    const cfgPath = path.join(tmpDir, "config.yaml");
    try {
      await fs.writeFile(cfgPath, generateDefaultConfigYaml(), "utf8");
      const { config } = await loadConfig(cfgPath);

      expect(config.version).toBe(1);
      expect(Object.keys(config.subscriptions)).toEqual([]);
      expect(config.primary_tool.mcp_config_path).toBe("~/.gemini/config/mcp_config.json");

      const sample = LoaConfigSchema.parse({
        version: 1,
        subscriptions: {
          "minimax-token-plan": {
            display_name: "MiniMax Token Plan",
            provider_type: "minimax",
            auth: { secret_ref: "keychain:loa/minimax-token-plan" },
            endpoints: {
              anthropic: "https://api.minimaxi.com/anthropic",
              openai: "https://api.minimaxi.com/v1",
            },
            models: [
              {
                id: "MiniMax-M3",
                alias: "minimax-m3",
                capabilities: ["text", "coding"],
                preferred_protocol: "anthropic",
                context_window: 200000,
              },
            ],
          },
          "volc-agent-plan": {
            display_name: "火山引擎 Agent Plan",
            provider_type: "volcengine_ark",
            auth: { secret_ref: "keychain:loa/volc-agent-plan" },
            endpoints: {
              anthropic: "https://ark.cn-beijing.volces.com/api/plan",
              openai: "https://ark.cn-beijing.volces.com/api/plan/v3",
              image_gen: "https://ark.cn-beijing.volces.com/api/plan/v3/images/generations",
            },
            models: [
              {
                id: "doubao-seed-2.1-pro",
                alias: "doubao-code",
                capabilities: ["text", "coding"],
                preferred_protocol: "openai",
                context_window: 256000,
              },
              {
                id: "doubao-seedream-5.0-pro",
                alias: "seedream-5",
                capabilities: ["image_gen"],
                preferred_protocol: "volc_image",
              },
            ],
          },
        },
      });

      const mmSub = sample.subscriptions["minimax-token-plan"]!;
      expect(resolveModel(mmSub, "minimax-m3")?.id).toBe("MiniMax-M3");
      expect(negotiateWireProtocol(mmSub, mmSub.models[0]!, ["openai", "anthropic"], "openai")).toBe(
        "anthropic"
      );

      const volcSub = sample.subscriptions["volc-agent-plan"]!;
      expect(resolveModel(volcSub, "seedream-5")?.id).toBe("doubao-seedream-5.0-pro");
      expect(
        negotiateWireProtocol(volcSub, volcSub.models[0]!, ["openai", "anthropic"], "anthropic")
      ).toBe("openai");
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

  it("resolves cross-protocol translation plans when no direct protocol matches", () => {
    const config = LoaConfigSchema.parse({
      version: 1,
      subscriptions: {
        "openai-only": {
          display_name: "OpenAI Only",
          provider_type: "openai_compatible",
          auth: { secret_ref: "env:OAI_KEY" },
          endpoints: { openai: "https://api.example.com/v1" },
          models: [{ id: "gpt-code", capabilities: ["coding"], preferred_protocol: "openai" }],
        },
      },
    });
    const sub = config.subscriptions["openai-only"]!;
    const model = sub.models[0]!;
    expect(negotiateWireProtocol(sub, model, ["anthropic"])).toBeNull();
    expect(resolveProtocolPlan(sub, model, ["anthropic"])).toEqual({
      clientProtocol: "anthropic",
      upstreamProtocol: "openai",
      translated: true,
    });
  });

  it("normalizes MiniMax and Volcengine arkcli quota health and ranks auto routes", async () => {
    const now = Date.parse("2026-12-10T08:00:00Z");

    const mmHealth = normalizeQuotaHealth(
      {
        subscriptionId: "minimax-token-plan",
        displayName: "MiniMax",
        enabled: true,
        accuracy: "api_exact",
        resetCycle: "rolling_5h_and_weekly",
        localUsage: {
          subscriptionId: "minimax-token-plan",
          requests: 2,
          succeeded: 2,
          failed: 0,
          inputTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
          generatedImages: 0,
        },
        remoteQuota: {
          model_remains: [
            {
              model_name: "general",
              remains_time: 1.5 * 3_600_000,
              current_interval_remaining_percent: 95,
              current_weekly_remaining_percent: 80,
              weekly_remains_time: 72 * 3_600_000,
            },
          ],
        },
      },
      "coding",
      now
    );
    expect(mmHealth.accuracy).toBe("api_exact");
    expect(mmHealth.effectiveRemainingRatio).toBeCloseTo(0.8);
    expect(mmHealth.exhausted).toBe(false);
    expect(mmHealth.soonestResetHours).toBeCloseTo(1.5);

    const volcExhausted = normalizeQuotaHealth(
      {
        subscriptionId: "volc-agent-plan",
        displayName: "Volc",
        enabled: true,
        accuracy: "api_exact",
        resetCycle: "monthly",
        localUsage: {
          subscriptionId: "volc-agent-plan",
          requests: 0,
          succeeded: 0,
          failed: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          generatedImages: 0,
        },
        remoteQuota: {
          source: "arkcli",
          items: [
            {
              subscribed: true,
              periods: [
                { label: "5h", used: 9900, total: 10000, remaining: 100, percent: 99 },
                { label: "monthly", used: 20000, total: 100000, remaining: 80000, percent: 20 },
              ],
            },
          ],
        },
      },
      "coding",
      now
    );
    expect(volcExhausted.effectiveRemainingRatio).toBeCloseTo(0.01);
    expect(volcExhausted.exhausted).toBe(true);

    // End-to-end auto routing prefers direct protocol + healthier local ledger
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-route-test-"));
    try {
      const ledger = new UsageLedger(path.join(tmpDir, "usage.jsonl"));
      // Record failures on sub-a so sub-b scores higher
      for (let i = 0; i < 4; i++) {
        await ledger.append({
          id: `err-${i}`,
          timestamp: new Date(now).toISOString(),
          runId: `r-${i}`,
          kind: "agent_proxy",
          subscriptionId: "sub-a",
          modelId: "model-a",
          protocol: "openai",
          status: "error",
          latencyMs: 100,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          generatedImages: 0,
        });
      }

      const config = LoaConfigSchema.parse({
        version: 1,
        subscriptions: {
          "sub-a": {
            display_name: "Sub A (OpenAI only, flaky)",
            provider_type: "openai_compatible",
            auth: { secret_ref: "env:KEY_A" },
            endpoints: { openai: "https://a.example.com/v1" },
            models: [{ id: "model-a", capabilities: ["coding"], context_window: 200000 }],
          },
          "sub-b": {
            display_name: "Sub B (Anthropic direct, healthy)",
            provider_type: "anthropic_compatible",
            auth: { secret_ref: "env:KEY_B" },
            endpoints: { anthropic: "https://b.example.com/anthropic" },
            models: [
              {
                id: "model-b",
                capabilities: ["coding"],
                preferred_protocol: "anthropic",
                context_window: 256000,
              },
            ],
          },
        },
      });

      const decision = await selectOptimalRoute(
        config,
        new DefaultSecretResolver({ KEY_A: "k1", KEY_B: "k2" }),
        ledger,
        {
          capability: "coding",
          subscription: "auto",
          toolSupportedProtocols: ["anthropic"],
          nowMs: now,
        }
      );

      expect(decision.autoSelected).toBe(true);
      expect(decision.selected.subscriptionId).toBe("sub-b");
      expect(decision.selected.protocolPlan?.translated).toBe(false);
      expect(decision.fallbacks).toHaveLength(1);
      expect(decision.fallbacks[0]?.subscriptionId).toBe("sub-a");
      expect(decision.fallbacks[0]?.protocolPlan?.translated).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
