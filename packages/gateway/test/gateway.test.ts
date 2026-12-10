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
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [{ message: { role: "assistant", content: "hello from openai mock" } }],
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          })
        );
        return;
      }

      if (url.endsWith("/v1/messages")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            content: [{ type: "text", text: "hello from anthropic mock" }],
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
});
