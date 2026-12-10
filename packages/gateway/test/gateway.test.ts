import http from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DefaultSecretResolver, LoaConfigSchema, UsageLedger } from "@loa-ai/core";
import { LocalGatewayServer, buildUpstreamUrl, invokeModelDirect } from "../src/index.js";

function startMockUpstream() {
  const received: Array<{
    path: string;
    auth?: string;
    xApiKey?: string;
    body: Record<string, unknown>;
  }> = [];

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const url = req.url ?? "/";
      const raw = Buffer.concat(chunks).toString("utf8");
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      received.push({
        path: url,
        auth: req.headers["authorization"] as string | undefined,
        xApiKey: req.headers["x-api-key"] as string | undefined,
        body: parsed,
      });

      if (url === "/fake-image.png") {
        res.writeHead(200, { "content-type": "image/png" });
        res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        return;
      }

      if (url.endsWith("/images/generations")) {
        const addr = server.address() as AddressInfo;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            created: 1733800000,
            data: [{ url: `http://127.0.0.1:${addr.port}/fake-image.png`, size: "1024x1024" }],
            usage: { generated_images: 1, output_tokens: 120, total_tokens: 150 },
          })
        );
        return;
      }

      if (url.endsWith("/chat/completions") && parsed["stream"] === true) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { content: "hi" } }] })}\n\n`
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [],
            usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
          })}\n\n`
        );
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }

      if (url.endsWith("/chat/completions")) {
        if (parsed["model"] === "flaky-model") {
          res.writeHead(429, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "rate limit" } }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: "chatcmpl_mock_1",
            choices: [
              {
                message: {
                  role: "assistant",
                  content: "hello from openai mock",
                  ...(Array.isArray(parsed["tools"])
                    ? {
                        tool_calls: [
                          {
                            id: "call_1",
                            type: "function",
                            function: { name: "read_file", arguments: '{"path":"README.md"}' },
                          },
                        ],
                      }
                    : {}),
                },
                finish_reason: Array.isArray(parsed["tools"]) ? "tool_calls" : "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          })
        );
        return;
      }

      if (url.endsWith("/v1/messages") && parsed["stream"] === true) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(
          `event: message_start\ndata: ${JSON.stringify({
            type: "message_start",
            message: { id: "msg_1", usage: { input_tokens: 14, output_tokens: 0 } },
          })}\n\n`
        );
        res.write(
          `event: content_block_start\ndata: ${JSON.stringify({
            type: "content_block_start",
            index: 0,
            content_block: { type: "text", text: "" },
          })}\n\n`
        );
        res.write(
          `event: content_block_delta\ndata: ${JSON.stringify({
            type: "content_block_delta",
            index: 0,
            delta: { type: "text_delta", text: "streamed from anthropic" },
          })}\n\n`
        );
        res.write(
          `event: message_delta\ndata: ${JSON.stringify({
            type: "message_delta",
            delta: { stop_reason: "end_turn" },
            usage: { output_tokens: 6 },
          })}\n\n`
        );
        res.write(`event: message_stop\ndata: ${JSON.stringify({ type: "message_stop" })}\n\n`);
        res.end();
        return;
      }

      if (url.endsWith("/v1/messages")) {
        if (parsed["model"] === "flaky-anthropic") {
          res.writeHead(503, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "overloaded" } }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: "msg_mock_1",
            content: [{ type: "text", text: "hello from anthropic mock" }],
            stop_reason: "end_turn",
            usage: { input_tokens: 20, output_tokens: 9 },
          })
        );
        return;
      }

      res.writeHead(404);
      res.end("not found");
    });
  });

  return new Promise<{
    baseUrl: string;
    received: typeof received;
    close: () => Promise<void>;
  }>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        received,
        close: () => new Promise((r, rej) => server.close((e) => (e ? rej(e) : r()))),
      });
    });
  });
}

describe("@loa-ai/gateway", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("normalizes anthropic /v1/messages and deduplicates versioned openai prefixes", () => {
    expect(buildUpstreamUrl("https://api.minimaxi.com/anthropic", "anthropic", "/messages")).toBe(
      "https://api.minimaxi.com/anthropic/v1/messages"
    );
    expect(buildUpstreamUrl("https://ark.cn-beijing.volces.com/api/plan", "anthropic", "/v1/messages")).toBe(
      "https://ark.cn-beijing.volces.com/api/plan/v1/messages"
    );
    expect(buildUpstreamUrl("https://api.anthropic.com/v1", "anthropic", "/v1/messages")).toBe(
      "https://api.anthropic.com/v1/messages"
    );
    expect(
      buildUpstreamUrl("https://ark.cn-beijing.volces.com/api/plan/v3", "openai", "/v1/chat/completions")
    ).toBe("https://ark.cn-beijing.volces.com/api/plan/v3/chat/completions");
  });

  it("enforces ephemeral tokens, locks model ID, replaces credentials, and counts SSE usage", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-gw-test-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const upstream = await startMockUpstream();
    cleanups.push(() => upstream.close());

    const secretResolver = new DefaultSecretResolver({ REAL_UPSTREAM_KEY: "sk-real-top-secret" });
    const ledger = new UsageLedger(path.join(tmpDir, "usage.jsonl"));
    const gateway = new LocalGatewayServer({ secretResolver, ledger });
    await gateway.start(0);
    cleanups.push(() => gateway.stop());

    // 1. Missing token -> 401
    const unauth = await fetch(`${gateway.getRouteBaseUrl("openai")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "any" }),
    });
    expect(unauth.status).toBe(401);

    // 2. Mint scoped grant
    const grant = gateway.tokens.mint({
      runId: "run-1",
      subscriptionId: "volc-agent-plan",
      modelId: "locked-model-v1",
      toolId: "opencode",
      allowedProtocol: "openai",
      upstreamBaseUrl: upstream.baseUrl,
      secretRef: "env:REAL_UPSTREAM_KEY",
      ttlMs: 30_000,
    });

    // Wrong protocol -> 403
    const wrongProto = await fetch(`${gateway.getRouteBaseUrl("anthropic")}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": grant.token, "content-type": "application/json" },
      body: JSON.stringify({ model: "other" }),
    });
    expect(wrongProto.status).toBe(403);

    // Valid streaming call attempting model spoofing -> gateway locks model & swaps real key
    const okRes = await fetch(`${gateway.getRouteBaseUrl("openai")}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${grant.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ model: "spoofed-expensive-model", stream: true }),
    });
    expect(okRes.status).toBe(200);
    const sseBody = await okRes.text();
    expect(sseBody).toContain("[DONE]");

    expect(upstream.received).toHaveLength(1);
    expect(upstream.received[0]!.auth).toBe("Bearer sk-real-top-secret");
    expect(upstream.received[0]!.body["model"]).toBe("locked-model-v1");
    expect(grant.stats.requests).toBe(1);
    expect(grant.stats.totalTokens).toBe(20);

    // Revoke token -> 401
    gateway.tokens.revoke(grant.token);
    const afterRevoke = await fetch(`${gateway.getRouteBaseUrl("openai")}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${grant.token}` },
    });
    expect(afterRevoke.status).toBe(401);
  });

  it("supports direct text (Anthropic) and image_gen (Seedream) with local file download", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-model-test-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const upstream = await startMockUpstream();
    cleanups.push(() => upstream.close());

    const config = LoaConfigSchema.parse({
      version: 1,
      defaults: { artifact_dir: path.join(tmpDir, "artifacts") },
      subscriptions: {
        "minimax-token-plan": {
          display_name: "MiniMax",
          provider_type: "minimax",
          auth: { secret_ref: "env:MM_KEY" },
          endpoints: { anthropic: upstream.baseUrl },
          models: [
            {
              id: "MiniMax-M2.5",
              alias: "mm-code",
              capabilities: ["text", "coding"],
              preferred_protocol: "anthropic",
            },
          ],
        },
        "volc-agent-plan": {
          display_name: "Volc",
          provider_type: "volcengine_ark",
          auth: { secret_ref: "env:VOLC_KEY" },
          endpoints: {
            openai: upstream.baseUrl,
            image_gen: `${upstream.baseUrl}/images/generations`,
          },
          models: [
            {
              id: "doubao-seedream-5-0-260128",
              alias: "seedream-5",
              capabilities: ["image_gen"],
              preferred_protocol: "volc_image",
            },
          ],
        },
      },
    });

    const secretResolver = new DefaultSecretResolver({
      MM_KEY: "mm-real-key",
      VOLC_KEY: "volc-real-key",
    });
    const ledger = new UsageLedger(path.join(tmpDir, "usage.jsonl"));

    const textRes = await invokeModelDirect(
      {
        subscription: "minimax-token-plan",
        model: "mm-code",
        taskType: "text",
        prompt: "say hi",
      },
      { config, secretResolver, ledger }
    );
    expect(textRes.text).toBe("hello from anthropic mock");
    expect(textRes.usage.totalTokens).toBe(29);

    const imgRes = await invokeModelDirect(
      {
        subscription: "volc-agent-plan",
        model: "seedream-5",
        taskType: "image_gen",
        prompt: "minimal logo",
        cwd: tmpDir,
        imageOptions: { size: "1024x1024", outputPath: "assets/custom-icon.png" },
      },
      { config, secretResolver, ledger }
    );
    const expectedOutImg = path.join(tmpDir, "assets", "custom-icon.png");
    expect(imgRes.savedFiles).toHaveLength(1);
    expect(imgRes.savedFiles?.[0]?.path).toBe(expectedOutImg);
    const savedBytes = await fs.readFile(expectedOutImg);
    expect(savedBytes.length).toBe(8);

    // When outputPath is omitted but cwd is provided, default to <cwd>/assets/ instead of artifact_dir
    const cwdDefaultImgRes = await invokeModelDirect(
      {
        subscription: "volc-agent-plan",
        model: "seedream-5",
        taskType: "image_gen",
        prompt: "another icon",
        cwd: tmpDir,
      },
      { config, secretResolver, ledger }
    );
    expect(cwdDefaultImgRes.savedFiles?.[0]?.path.startsWith(path.join(tmpDir, "assets"))).toBe(
      true
    );
  });

  it("translates Anthropic <-> OpenAI (JSON and SSE streaming) in gateway proxy", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-translate-test-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const upstream = await startMockUpstream();
    cleanups.push(() => upstream.close());

    const secretResolver = new DefaultSecretResolver({
      OAI_KEY: "sk-oai-real",
      ANT_KEY: "sk-ant-real",
    });
    const ledger = new UsageLedger(path.join(tmpDir, "usage.jsonl"));
    const gateway = new LocalGatewayServer({ secretResolver, ledger });
    await gateway.start(0);
    cleanups.push(() => gateway.stop());

    // 1. Anthropic client -> OpenAI upstream (JSON with tools + SSE streaming)
    const a2oGrant = gateway.tokens.mint({
      runId: "run-a2o",
      subscriptionId: "openai-only",
      modelId: "locked-oai-model",
      toolId: "claude",
      allowedProtocol: "anthropic",
      upstreamProtocol: "openai",
      upstreamBaseUrl: upstream.baseUrl,
      secretRef: "env:OAI_KEY",
      ttlMs: 30_000,
    });

    const a2oJsonRes = await fetch(`${gateway.getRouteBaseUrl("anthropic")}/v1/messages`, {
      method: "POST",
      headers: {
        "x-api-key": a2oGrant.token,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4",
        system: "You are concise.",
        max_tokens: 512,
        messages: [{ role: "user", content: "Read README" }],
        tools: [
          {
            name: "read_file",
            description: "Read a file",
            input_schema: { type: "object", properties: { path: { type: "string" } } },
          },
        ],
      }),
    });
    expect(a2oJsonRes.status).toBe(200);
    const a2oJson = (await a2oJsonRes.json()) as {
      type: string;
      stop_reason: string;
      content: Array<{ type: string; text?: string; name?: string; input?: Record<string, unknown> }>;
      usage: { input_tokens: number; output_tokens: number };
    };
    expect(a2oJson.type).toBe("message");
    expect(a2oJson.stop_reason).toBe("tool_use");
    expect(a2oJson.content.some((b) => b.type === "text" && b.text === "hello from openai mock")).toBe(
      true
    );
    expect(
      a2oJson.content.some(
        (b) => b.type === "tool_use" && b.name === "read_file" && b.input?.["path"] === "README.md"
      )
    ).toBe(true);
    expect(a2oJson.usage.input_tokens).toBe(10);
    expect(upstream.received[0]?.path).toBe("/chat/completions");
    expect(upstream.received[0]?.auth).toBe("Bearer sk-oai-real");
    expect(upstream.received[0]?.body["model"]).toBe("locked-oai-model");

    // Streaming Anthropic client -> OpenAI SSE upstream
    const a2oSseRes = await fetch(`${gateway.getRouteBaseUrl("anthropic")}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": a2oGrant.token, "content-type": "application/json" },
      body: JSON.stringify({
        model: "ignored",
        max_tokens: 128,
        stream: true,
        messages: [{ role: "user", content: "hi" }],
      }),
    });
    expect(a2oSseRes.status).toBe(200);
    const a2oSseText = await a2oSseRes.text();
    expect(a2oSseText).toContain("event: message_start");
    expect(a2oSseText).toContain("text_delta");
    expect(a2oSseText).toContain("event: message_stop");
    expect(a2oGrant.stats.totalTokens).toBe(35);

    // 2. OpenAI client -> Anthropic upstream (JSON + SSE streaming)
    const o2aGrant = gateway.tokens.mint({
      runId: "run-o2a",
      subscriptionId: "anthropic-only",
      modelId: "locked-ant-model",
      toolId: "opencode",
      allowedProtocol: "openai",
      upstreamProtocol: "anthropic",
      upstreamBaseUrl: upstream.baseUrl,
      secretRef: "env:ANT_KEY",
      ttlMs: 30_000,
    });

    const o2aJsonRes = await fetch(`${gateway.getRouteBaseUrl("openai")}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${o2aGrant.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "spoof",
        messages: [
          { role: "system", content: "Be brief" },
          { role: "user", content: "hello" },
        ],
      }),
    });
    expect(o2aJsonRes.status).toBe(200);
    const o2aJson = (await o2aJsonRes.json()) as {
      choices: Array<{ message: { content: string }; finish_reason: string }>;
      usage: { total_tokens: number };
    };
    expect(o2aJson.choices[0]?.message.content).toBe("hello from anthropic mock");
    expect(o2aJson.choices[0]?.finish_reason).toBe("stop");
    expect(o2aJson.usage.total_tokens).toBe(29);

    const o2aSseRes = await fetch(`${gateway.getRouteBaseUrl("openai")}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${o2aGrant.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "spoof",
        stream: true,
        messages: [{ role: "user", content: "stream please" }],
      }),
    });
    expect(o2aSseRes.status).toBe(200);
    const o2aSseText = await o2aSseRes.text();
    expect(o2aSseText).toContain("streamed from anthropic");
    expect(o2aSseText).toContain("data: [DONE]");
    expect(o2aGrant.stats.totalTokens).toBe(49);
  });

  it("fails over automatically on 429/503 in gateway proxy and direct auto model invocation", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-failover-test-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const upstream = await startMockUpstream();
    cleanups.push(() => upstream.close());

    const secretResolver = new DefaultSecretResolver({
      KEY_PRIMARY: "sk-primary",
      KEY_BACKUP: "sk-backup",
    });
    const ledger = new UsageLedger(path.join(tmpDir, "usage.jsonl"));
    const gateway = new LocalGatewayServer({ secretResolver, ledger });
    await gateway.start(0);
    cleanups.push(() => gateway.stop());

    // Gateway proxy failover: primary hits 429, seamlessly fails over to backup (cross-protocol too!)
    const grant = gateway.tokens.mint({
      runId: "run-fo",
      subscriptionId: "primary-sub",
      modelId: "flaky-model",
      toolId: "opencode",
      allowedProtocol: "openai",
      upstreamProtocol: "openai",
      upstreamBaseUrl: upstream.baseUrl,
      secretRef: "env:KEY_PRIMARY",
      fallbackTargets: [
        {
          subscriptionId: "backup-sub",
          modelId: "healthy-ant-model",
          upstreamProtocol: "anthropic",
          upstreamBaseUrl: upstream.baseUrl,
          secretRef: "env:KEY_BACKUP",
        },
      ],
      ttlMs: 30_000,
    });

    const foRes = await fetch(`${gateway.getRouteBaseUrl("openai")}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${grant.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ model: "any", messages: [{ role: "user", content: "hi" }] }),
    });
    expect(foRes.status).toBe(200);
    const foJson = (await foRes.json()) as { choices: Array<{ message: { content: string } }> };
    expect(foJson.choices[0]?.message.content).toBe("hello from anthropic mock");
    expect(grant.stats.failovers).toBe(1);
    expect(grant.stats.lastSubscriptionId).toBe("backup-sub");

    // Direct invokeModelDirect with subscription: "auto" fails over from 503 primary to healthy backup
    const config = LoaConfigSchema.parse({
      version: 1,
      subscriptions: {
        "a-primary": {
          display_name: "Primary (503)",
          provider_type: "anthropic_compatible",
          auth: { secret_ref: "env:KEY_PRIMARY" },
          endpoints: { anthropic: upstream.baseUrl },
          models: [
            {
              id: "flaky-anthropic",
              capabilities: ["text"],
              preferred_protocol: "anthropic",
              context_window: 300000,
            },
          ],
        },
        "b-backup": {
          display_name: "Backup (200)",
          provider_type: "openai_compatible",
          auth: { secret_ref: "env:KEY_BACKUP" },
          endpoints: { openai: upstream.baseUrl },
          models: [
            {
              id: "healthy-oai",
              capabilities: ["text"],
              preferred_protocol: "openai",
              context_window: 128000,
            },
          ],
        },
      },
    });

    const directRes = await invokeModelDirect(
      {
        subscription: "auto",
        taskType: "text",
        prompt: "hello failover",
      },
      { config, secretResolver, ledger }
    );
    expect(directRes.subscription).toBe("b-backup");
    expect(directRes.text).toBe("hello from openai mock");
    expect(directRes.routing?.autoSelected).toBe(true);
    expect(directRes.routing?.failovers).toBe(1);
  });
});
