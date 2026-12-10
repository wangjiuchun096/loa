import http from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DefaultSecretResolver, LoaConfigSchema, UsageLedger } from "@loa-ai/core";
import { LocalGatewayServer } from "@loa-ai/gateway";
import {
  KimiAdapter,
  OpenCodeAdapter,
  ToolRegistry,
  invokeAgent,
  type ToolAdapter,
} from "../src/index.js";

describe("@loa-ai/runner", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("prepares isolated zero-pollution config for OpenCode and Kimi adapters", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-adapter-test-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const opencode = new OpenCodeAdapter();
    const ocPrepared = await opencode.prepareCommand(
      {
        runId: "r1",
        cwd: tmpDir,
        prompt: "refactor index.ts",
        modelId: "MiniMax-M2.5",
        permissionMode: "workspace_write",
        gatewayBaseUrl: "http://127.0.0.1:40000/r/anthropic",
        ephemeralToken: "loa_ep_fake123",
        protocol: "anthropic",
        tempDir: tmpDir,
      },
      "/usr/local/bin/opencode"
    );

    expect(ocPrepared.args).toContain("--standalone");
    expect(ocPrepared.args).toContain("--archived");
    expect(ocPrepared.args).toContain("loa/MiniMax-M2.5");
    expect(ocPrepared.env["OPENCODE_CONFIG"]).toBe(path.join(tmpDir, "opencode.json"));
    const ocJson = JSON.parse(await fs.readFile(ocPrepared.tempConfigPath, "utf8")) as {
      provider: { loa: { npm: string; options: { apiKey: string; baseURL: string } } };
    };
    expect(ocJson.provider.loa.npm).toBe("@ai-sdk/anthropic");
    expect(ocJson.provider.loa.options.apiKey).toBe("loa_ep_fake123");

    const kimi = new KimiAdapter();
    const kimiPrepared = await kimi.prepareCommand(
      {
        runId: "r2",
        cwd: tmpDir,
        prompt: "review code",
        modelId: "doubao-seed-2-0-code",
        contextWindow: 256000,
        permissionMode: "workspace_write",
        gatewayBaseUrl: "http://127.0.0.1:40000/r/openai",
        ephemeralToken: "loa_ep_fake456",
        protocol: "openai",
        tempDir: tmpDir,
      },
      "/Users/jc/.kimi-code/bin/kimi"
    );

    expect(kimiPrepared.args).toContain("-m");
    expect(kimiPrepared.args).toContain("loa_target");
    expect(kimiPrepared.args).toContain("--yolo");
    expect(kimiPrepared.args).toContain("-p");
    expect(kimiPrepared.env["KIMI_CODE_HOME"]).toBe(path.join(tmpDir, "kimi-home"));
    const tomlText = await fs.readFile(kimiPrepared.tempConfigPath, "utf8");
    expect(tomlText).toContain('type = "openai_legacy"');
    expect(tomlText).toContain('api_key = "loa_ep_fake456"');
    expect(tomlText).toContain('model = "doubao-seed-2-0-code"');
  });

  it("executes child CLI through loopback gateway, revokes token, and cleans tempDir", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "loa-e2e-runner-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    // Mock upstream LLM server
    let seenUpstreamAuth: string | undefined;
    const upstreamServer = http.createServer((req, res) => {
      seenUpstreamAuth = req.headers["authorization"] as string | undefined;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: "agent task completed" } }],
          usage: { prompt_tokens: 30, completion_tokens: 15, total_tokens: 45 },
        })
      );
    });
    await new Promise<void>((r) => upstreamServer.listen(0, "127.0.0.1", r));
    cleanups.push(() => new Promise((r) => upstreamServer.close(() => r())));
    const upstreamPort = (upstreamServer.address() as AddressInfo).port;

    // Fake CLI adapter that calls the gateway using its injected ephemeral token
    let capturedTempDir = "";
    const fakeAdapter: ToolAdapter = {
      id: "fake-cli",
      supportedProtocols: () => ["openai"],
      detect: async () => ({
        id: "fake-cli",
        installed: true,
        binaryPath: process.execPath,
        version: "1.0.0",
        supportedProtocols: ["openai"],
      }),
      prepareCommand: async (spec, binaryPath) => {
        capturedTempDir = spec.tempDir;
        const scriptPath = path.join(spec.tempDir, "fake-agent.mjs");
        await fs.writeFile(
          scriptPath,
          `
          const res = await fetch(${JSON.stringify(`${spec.gatewayBaseUrl}/chat/completions`)}, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "authorization": "Bearer " + process.env.FAKE_TOKEN
            },
            body: JSON.stringify({ model: "should-be-overridden", messages: [{ role: "user", content: "hi" }] })
          });
          const data = await res.json();
          console.log(data.choices[0].message.content);
          `,
          "utf8"
        );
        return {
          command: binaryPath,
          args: [scriptPath],
          env: { FAKE_TOKEN: spec.ephemeralToken },
          tempConfigPath: scriptPath,
        };
      },
      parseOutput: (stdout) => ({ summary: stdout.trim(), structuredEvents: 0 }),
    };

    const config = LoaConfigSchema.parse({
      version: 1,
      defaults: {
        run_log_dir: path.join(tmpRoot, "runs"),
        allowed_cwd_roots: [tmpRoot],
      },
      subscriptions: {
        "volc-agent-plan": {
          display_name: "Volc",
          provider_type: "volcengine_ark",
          auth: { secret_ref: "env:REAL_KEY" },
          endpoints: { openai: `http://127.0.0.1:${upstreamPort}` },
          models: [
            {
              id: "doubao-seed-2-0-code",
              capabilities: ["coding"],
              preferred_protocol: "openai",
            },
          ],
        },
      },
      tools: {
        "fake-cli": { enabled: true, binary: "auto", preferred_protocol: "openai" },
      },
    });

    const secretResolver = new DefaultSecretResolver({ REAL_KEY: "sk-real-volc-secret" });
    const ledger = new UsageLedger(path.join(tmpRoot, "usage.jsonl"));
    const gateway = new LocalGatewayServer({ secretResolver, ledger });
    const toolRegistry = new ToolRegistry([fakeAdapter]);
    cleanups.push(() => gateway.stop());

    const result = await invokeAgent(
      {
        tool: "fake-cli",
        subscription: "volc-agent-plan",
        model: "doubao-seed-2-0-code",
        prompt: "do something",
        cwd: tmpRoot,
      },
      { config, secretResolver, gateway, toolRegistry }
    );

    expect(result.status).toBe("succeeded");
    expect(result.summary).toBe("agent task completed");
    expect(result.usage.totalTokens).toBe(45);
    expect(seenUpstreamAuth).toBe("Bearer sk-real-volc-secret");
    expect(gateway.tokens.activeCount).toBe(0);

    // Temp dir must be deleted
    await expect(fs.access(capturedTempDir)).rejects.toThrow();

    // Outside allowed_cwd_roots must be rejected
    await expect(
      invokeAgent(
        {
          tool: "fake-cli",
          subscription: "volc-agent-plan",
          model: "doubao-seed-2-0-code",
          prompt: "escape",
          cwd: "/",
        },
        { config, secretResolver, gateway, toolRegistry }
      )
    ).rejects.toThrow(/outside configured defaults\.allowed_cwd_roots/);
  });
});
