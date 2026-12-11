import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DefaultSecretResolver,
  LOA_VERSION,
  UsageLedger,
  saveConfig,
  LoaConfigSchema,
} from "@loa-ai/core";
import { ToolRegistry, applyStaticProfile } from "@loa-ai/runner";
import { LoaDaemonServer, generateLaunchAgentPlist } from "../src/index.js";

async function startMockOpenAiUpstream(): Promise<{
  url: string;
  receivedAuth: string[];
  close(): Promise<void>;
}> {
  const receivedAuth: string[] = [];
  const server = http.createServer(async (req, res) => {
    receivedAuth.push(String(req.headers.authorization ?? ""));
    if (req.method === "GET" && (req.url === "/v1/models" || req.url === "/models")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          object: "list",
          data: [{ id: "gpt-coder" }, { id: "gpt-4.1" }],
        })
      );
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { model?: string };

    const resp = JSON.stringify({
      id: "chatcmpl-static-1",
      object: "chat.completion",
      model: body.model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "STATIC_PROXY_OK" },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
    });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(resp);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${addr.port}/v1`,
    receivedAuth,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("@loa-ai/daemon", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("serves Web Control Panel, REST API with CSRF guard, static proxy translation, and Streamable HTTP MCP", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-daemon-test-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const upstream = await startMockOpenAiUpstream();
    cleanups.push(() => upstream.close());

    const cfgPath = path.join(tmpDir, "config.yaml");
    const dbPath = path.join(tmpDir, "loa.db");
    const statePath = path.join(tmpDir, "static-profiles.json");
    const claudeCfgPath = path.join(tmpDir, "claude-settings.json");

    const config = LoaConfigSchema.parse({
      version: 1,
      subscriptions: {
        "openai-only-sub": {
          display_name: "OpenAI Only Sub",
          provider_type: "openai_compatible",
          enabled: true,
          auth: { secret_ref: "env:TEST_API_KEY" },
          endpoints: { openai: upstream.url },
          quota: { source: "local_ledger", reset_cycle: "monthly" },
          models: [
            {
              id: "gpt-coder",
              alias: "coder",
              capabilities: ["text", "coding"],
              preferred_protocol: "openai",
              context_window: 200000,
            },
          ],
        },
      },
    });
    await saveConfig(config, cfgPath);

    const secretResolver = new DefaultSecretResolver({ TEST_API_KEY: "sk-real-upstream-key" });
    const ledger = new UsageLedger(dbPath);
    cleanups.push(async () => ledger.close());

    const daemon = new LoaDaemonServer({
      configPath: cfgPath,
      host: "127.0.0.1",
      port: 0,
      secretResolver,
      ledger,
      toolRegistry: new ToolRegistry(),
      staticProfilesStatePath: statePath,
    });
    const bound = await daemon.start(0);
    cleanups.push(() => daemon.stop());

    // 1. Health & Web UI assets
    const healthRes = await fetch(`${bound.baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { status: string; version: string };
    expect(healthJson.status).toBe("ok");
    expect(healthJson.version).toBe(LOA_VERSION);

    const uiHtml = await (await fetch(`${bound.baseUrl}/`)).text();
    expect(uiHtml).toContain('<html lang="en">');
    expect(uiHtml).toContain("LOA — Local AI Asset Control Plane");
    expect(uiHtml).toContain('<meta name="color-scheme" content="light dark">');
    expect(uiHtml).toContain('id="lang-select"');
    expect(uiHtml).toContain('<option value="zh-CN">简体中文</option>');
    expect(uiHtml).toContain('<option value="zh-TW">繁體中文</option>');

    const i18nRes = await fetch(`${bound.baseUrl}/i18n.js`);
    expect(i18nRes.status).toBe(200);
    expect(i18nRes.headers.get("content-type")).toContain("text/javascript");
    const i18nSrc = await i18nRes.text();
    expect(i18nSrc).toContain('DEFAULT_LOCALE = "en"');

    // Favicon returns 200 without 404 console errors
    const favSvgRes = await fetch(`${bound.baseUrl}/favicon.svg`);
    expect(favSvgRes.status).toBe(200);
    expect(favSvgRes.headers.get("content-type")).toContain("image/svg+xml");
    const favIcoRes = await fetch(`${bound.baseUrl}/favicon.ico`);
    expect(favIcoRes.status).toBe(200);

    // Every HTML pattern attribute must compile cleanly under Unicode Sets (/v) mode
    for (const match of uiHtml.matchAll(/pattern="([^"]+)"/g)) {
      expect(() => new RegExp(match[1]!, "v")).not.toThrow();
    }

    // 2. REST API: overview & route simulation
    const overviewRes = await fetch(`${bound.baseUrl}/api/overview`);
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      version: string;
      ledgerBackend: string;
      quotas: Array<{ subscriptionId: string; secretStatus?: { available: boolean } }>;
      primaryTools: Array<{ id: string; mcpSynced: boolean }>;
    };
    expect(overview.version).toBe(LOA_VERSION);
    expect(overview.ledgerBackend).toBe("sqlite");
    expect(overview.quotas[0]?.subscriptionId).toBe("openai-only-sub");
    expect(overview.quotas[0]?.secretStatus?.available).toBe(true);
    expect(overview.primaryTools.map((p) => p.id)).toEqual([
      "antigravity",
      "cursor",
      "claude-code",
      "claude-desktop",
    ]);

    const primaryRes = await fetch(`${bound.baseUrl}/api/primary-tools`);
    expect(primaryRes.status).toBe(200);
    const primaryJson = (await primaryRes.json()) as {
      primaryTools: Array<{ id: string; mcpConfigPath: string }>;
    };
    expect(primaryJson.primaryTools.length).toBe(4);

    // Unknown primary tool disconnect returns 400
    const badPrimaryDel = await fetch(`${bound.baseUrl}/api/primary-tools/unknown-tool`, {
      method: "DELETE",
    });
    expect(badPrimaryDel.status).toBe(400);

    const routeRes = await fetch(`${bound.baseUrl}/api/route?capability=coding&tool=claude`);
    expect(routeRes.status).toBe(200);
    const routeJson = (await routeRes.json()) as {
      selected: { subscriptionId: string; protocolPlan: { translated: boolean } };
    };
    expect(routeJson.selected.subscriptionId).toBe("openai-only-sub");
    expect(routeJson.selected.protocolPlan.translated).toBe(true);

    // No eligible route returns 200 simulation payload instead of 500
    const noRouteRes = await fetch(`${bound.baseUrl}/api/route?capability=video_gen`);
    expect(noRouteRes.status).toBe(200);
    const noRouteJson = (await noRouteRes.json()) as {
      selected: null;
      candidates: unknown[];
      error: string;
    };
    expect(noRouteJson.selected).toBeNull();
    expect(noRouteJson.candidates).toEqual([]);
    expect(noRouteJson.error).toContain("No eligible route found");

    // Invalid limit query parameters are safely clamped
    const badRunsRes = await fetch(`${bound.baseUrl}/api/runs?limit=NaN`);
    expect(badRunsRes.status).toBe(200);
    const badUsageRes = await fetch(`${bound.baseUrl}/api/usage?limit=-10`);
    expect(badUsageRes.status).toBe(200);

    // 3. CSRF guard rejects cross-origin state-changing requests, while allowing native Tauri WebView origin
    const csrfRes = await fetch(`${bound.baseUrl}/api/subscriptions/bad`, {
      method: "DELETE",
      headers: { origin: "https://evil.example" },
    });
    expect(csrfRes.status).toBe(403);

    const tauriPreflight = await fetch(`${bound.baseUrl}/api/overview`, {
      method: "OPTIONS",
      headers: { origin: "tauri://localhost" },
    });
    expect(tauriPreflight.status).toBe(204);
    expect(tauriPreflight.headers.get("access-control-allow-origin")).toBe("tauri://localhost");

    // 4. Apply static profile for Claude -> routes Anthropic client to OpenAI upstream via daemon `/s/claude/anthropic`
    const switchRes = await applyStaticProfile(
      {
        toolId: "claude",
        subscriptionId: "openai-only-sub",
        modelId: "gpt-coder",
        mode: "gateway",
        daemonBaseUrl: bound.baseUrl,
        configTargetOverrides: { claude: claudeCfgPath },
        stateFilePath: statePath,
        backupsDir: path.join(tmpDir, "backups"),
      },
      {
        config,
        secretResolver,
        toolRegistry: daemon.toolRegistry,
        staticRoutes: daemon.gateway.staticRoutes,
      }
    );

    const staticProxyRes = await fetch(`${bound.baseUrl}/s/claude/anthropic/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": switchRes.entry.staticToken!,
      },
      body: JSON.stringify({
        model: "claude-sonnet-fake",
        max_tokens: 64,
        messages: [{ role: "user", content: "hi" }],
      }),
    });
    expect(staticProxyRes.status).toBe(200);
    const staticProxyBody = (await staticProxyRes.json()) as {
      content: Array<{ text: string }>;
    };
    expect(staticProxyBody.content[0]?.text).toBe("STATIC_PROXY_OK");
    expect(upstream.receivedAuth).toEqual(["Bearer sk-real-upstream-key"]);

    // Verify usage logged in SQLite as `static_proxy`
    const usageRes = await fetch(`${bound.baseUrl}/api/usage`);
    const usageJson = (await usageRes.json()) as {
      records: Array<{ kind: string; totalTokens: number }>;
    };
    expect(usageJson.records.some((r) => r.kind === "static_proxy" && r.totalTokens === 20)).toBe(
      true
    );

    // 5. Provider connectivity test, remote model fetch, config preview & missing run log fallback
    const testRes = await fetch(`${bound.baseUrl}/api/subscriptions/openai-only-sub/test`, {
      method: "POST",
    });
    expect(testRes.status).toBe(200);
    const testJson = (await testRes.json()) as { ok: boolean; modelCount?: number; latencyMs: number };
    expect(testJson.ok).toBe(true);
    expect(testJson.modelCount).toBe(2);

    const fetchModelsRes = await fetch(`${bound.baseUrl}/api/providers/fetch-models`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subscriptionId: "openai-only-sub" }),
    });
    expect(fetchModelsRes.status).toBe(200);
    const fetchModelsJson = (await fetchModelsRes.json()) as { ok: boolean; models: string[] };
    expect(fetchModelsJson.ok).toBe(true);
    expect(fetchModelsJson.models).toEqual(["gpt-4.1", "gpt-coder"]);

    const previewRes = await fetch(`${bound.baseUrl}/api/tools/codex/config-preview`);
    expect(previewRes.status).toBe(200);
    const previewJson = (await previewRes.json()) as { toolId: string; files: unknown[] };
    expect(previewJson.toolId).toBe("codex");
    expect(previewJson.files.length).toBe(2);

    await ledger.recordAgentRun({
      runId: "agt_missing_log_test",
      timestamp: new Date().toISOString(),
      tool: "claude",
      subscription: "openai-only-sub",
      model: "gpt-coder",
      protocol: "anthropic",
      upstreamProtocol: "openai",
      protocolTranslated: true,
      status: "succeeded",
      exitCode: 0,
      durationMs: 1200,
      cwd: tmpDir,
      promptPreview: "hello prompt",
      summary: "Stored SQLite summary fallback",
      changedFiles: ["a.ts"],
      requests: 1,
      inputTokens: 10,
      outputTokens: 5,
      totalTokens: 15,
      failovers: 0,
      autoSelected: false,
      logPath: path.join(tmpDir, "non-existent", "output.log"),
    });
    const missingLogRes = await fetch(`${bound.baseUrl}/api/runs/agt_missing_log_test/log`);
    expect(missingLogRes.status).toBe(200);
    const missingLogJson = (await missingLogRes.json()) as {
      logAvailable: boolean;
      logError: string;
      content: string;
      run: { summary: string; promptPreview: string };
    };
    expect(missingLogJson.logAvailable).toBe(false);
    expect(missingLogJson.logError).toBe("ENOENT");
    expect(missingLogJson.content).toBe("Stored SQLite summary fallback");
    expect(missingLogJson.run.promptPreview).toBe("hello prompt");

    // 6. Streamable HTTP MCP endpoint responds to JSON-RPC initialize
    const mcpRes = await fetch(`${bound.baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "vitest", version: "1.0.0" },
        },
      }),
    });
    expect(mcpRes.status).toBe(200);
    const mcpInit = (await mcpRes.json()) as { result?: { serverInfo?: { name: string; version: string } } };
    expect(mcpInit.result?.serverInfo?.name).toBe("loa");
    expect(mcpInit.result?.serverInfo?.version).toBe(LOA_VERSION);
  });

  it("generates a valid macOS LaunchAgent plist", () => {
    const plist = generateLaunchAgentPlist({
      nodePath: "/opt/homebrew/bin/node",
      cliScriptPath: "/Users/test/.loa/app/current/bin/loa.mjs",
      host: "127.0.0.1",
      port: 4318,
      logPath: "/Users/test/.loa/daemon.log",
    });
    expect(plist).toContain("<string>ai.loa.daemon</string>");
    expect(plist).toContain("<string>--foreground</string>");
    expect(plist).toContain("<key>RunAtLoad</key>");
  });
});
