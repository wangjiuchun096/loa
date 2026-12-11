import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  CapabilitySchema,
  DefaultSecretResolver,
  LOA_VERSION,
  PrimaryToolTargetSchema,
  PrimaryToolTransportSchema,
  SubscriptionConfigSchema,
  UsageLedger,
  checkForUpdates,
  configExists,
  detectInstallMethod,
  expandHome,
  generateDefaultConfigYaml,
  getDefaultConfigPath,
  getQuotaSummaries,
  getSelfSpawnSpec,
  loadConfig,
  normalizeQuotaHealth,
  readEmbeddedAsset,
  saveConfig,
  selectOptimalRoute,
  setMacKeychainSecret,
  type LoaConfig,
  type PrimaryToolTarget,
  type SecretResolver,
} from "@loa-ai/core";
import { LocalGatewayServer } from "@loa-ai/gateway";
import {
  ToolRegistry,
  applyStaticProfile,
  inspectToolConfigPreview,
  loadStaticProfilesState,
  restoreStaticProfile,
  syncStaticRoutesIntoRegistry,
} from "@loa-ai/runner";
import {
  createStreamableHttpMcpHandler,
  getDefaultPrimaryMcpConfigPath,
  syncPrimaryTool,
  unsyncPrimaryTool,
} from "@loa-ai/mcp-server";
import { getLaunchAgentPath } from "./lifecycle.js";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const SetSecretBodySchema = z.object({
  account: z.string().min(1).regex(/^[a-zA-Z0-9._-]+$/),
  service: z.string().min(1).regex(/^[a-zA-Z0-9._-]+$/).default("loa"),
  value: z.string().min(1),
});

const ApplyStaticProfileBodySchema = z.object({
  subscriptionId: z.string().min(1),
  modelId: z.string().min(1),
  mode: z.enum(["gateway", "direct"]).default("gateway"),
});

const SyncPrimaryBodySchema = z.object({
  target: PrimaryToolTargetSchema.default("antigravity"),
  transport: PrimaryToolTransportSchema.default("stdio"),
});

const FetchModelsBodySchema = z.object({
  subscriptionId: z.string().min(1).optional(),
  protocol: z.enum(["openai", "anthropic"]).optional(),
  baseUrl: z.string().url().optional(),
  apiKey: z.string().min(1).optional(),
});

export interface LoaDaemonServerOptions {
  configPath?: string;
  host?: string;
  port?: number;
  uiDir?: string;
  cliScriptPath?: string;
  staticProfilesStatePath?: string;
  secretResolver?: SecretResolver;
  ledger?: UsageLedger;
  toolRegistry?: ToolRegistry;
}

function resolveDefaultUiDir(): string {
  if (process.env["LOA_UI_DIR"]) {
    return path.resolve(process.env["LOA_UI_DIR"]);
  }
  const thisDir = import.meta.url
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.dirname(process.execPath);
  const candidates = [
    path.resolve(thisDir, "../ui"), // packages/daemon/dist -> packages/daemon/ui OR dist-release/bin -> dist-release/ui
    path.resolve(thisDir, "../Resources/ui"), // macOS .app bundle Resources
    path.resolve(thisDir, "../../daemon/ui"),
    path.resolve(thisDir, "ui"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "index.html"))) {
      return dir;
    }
  }
  return candidates[0]!;
}

function isLoopbackHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) return true;
  const hostname = hostHeader.replace(/:\d+$/, "").toLowerCase();
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}

function isAllowedOrigin(originHeader: string | undefined, expectedPort: number): boolean {
  if (!originHeader) return true; // Non-browser clients (curl/CLI) omit Origin
  // Allow native Tauri v2 WebView origins (macOS: tauri://localhost, fallback: http://tauri.localhost)
  if (
    originHeader === "tauri://localhost" ||
    originHeader === "http://tauri.localhost" ||
    originHeader === "https://tauri.localhost"
  ) {
    return true;
  }
  try {
    const parsed = new URL(originHeader);
    const isLocalHost =
      parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "::1";
    const portMatches =
      (parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80) === expectedPort;
    return parsed.protocol === "http:" && isLocalHost && portMatches;
  } catch {
    return false;
  }
}

function applyLoopbackCorsHeaders(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  expectedPort: number
): void {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin, expectedPort)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type, accept");
    res.setHeader("vary", "Origin");
  }
}

async function readJsonBody(req: http.IncomingMessage, maxBytes = 1024 * 1024): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error("Request body exceeds 1MB limit.");
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  return JSON.parse(text);
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

export class LoaDaemonServer {
  readonly secretResolver: SecretResolver;
  readonly ledger: UsageLedger;
  readonly toolRegistry: ToolRegistry;
  readonly gateway: LocalGatewayServer;

  private readonly uiDir: string;
  private readonly mcpHandler: (
    req: http.IncomingMessage,
    res: http.ServerResponse
  ) => Promise<void>;
  private server: http.Server | null = null;
  private boundHost = "127.0.0.1";
  private boundPort: number | null = null;
  private startedAtMs = 0;

  constructor(private readonly options: LoaDaemonServerOptions = {}) {
    this.secretResolver = options.secretResolver ?? new DefaultSecretResolver();
    this.ledger = options.ledger ?? new UsageLedger();
    this.toolRegistry = options.toolRegistry ?? new ToolRegistry();
    this.gateway = new LocalGatewayServer({
      secretResolver: this.secretResolver,
      ledger: this.ledger,
    });
    this.uiDir = options.uiDir ?? resolveDefaultUiDir();
    this.mcpHandler = createStreamableHttpMcpHandler({
      configPath: options.configPath,
      secretResolver: this.secretResolver,
      ledger: this.ledger,
      toolRegistry: this.toolRegistry,
      gateway: this.gateway,
    });
  }

  get isRunning(): boolean {
    return this.server !== null && this.boundPort !== null;
  }

  get port(): number {
    if (this.boundPort === null) {
      throw new Error("LoaDaemonServer is not running.");
    }
    return this.boundPort;
  }

  get baseUrl(): string {
    return `http://${this.boundHost}:${this.port}`;
  }

  private async getFreshConfig(): Promise<{ config: LoaConfig; path: string }> {
    if (!this.options.configPath) {
      const defaultPath = path.resolve(expandHome(getDefaultConfigPath()));
      if (!(await configExists(defaultPath))) {
        await fsp.mkdir(path.dirname(defaultPath), { recursive: true });
        await fsp.writeFile(defaultPath, generateDefaultConfigYaml(), "utf8");
      }
    }
    return loadConfig(this.options.configPath);
  }

  async refreshStaticRoutes(): Promise<number> {
    try {
      const { config } = await this.getFreshConfig();
      if (!config.daemon.static_routes_enabled) {
        this.gateway.staticRoutes.clear();
        return 0;
      }
      const bindings = await syncStaticRoutesIntoRegistry(
        config,
        this.gateway.staticRoutes,
        this.options.staticProfilesStatePath
      );
      return bindings.length;
    } catch {
      return 0;
    }
  }

  async start(overridePort?: number): Promise<{ host: string; port: number; baseUrl: string }> {
    if (this.server && this.boundPort !== null) {
      return { host: this.boundHost, port: this.boundPort, baseUrl: this.baseUrl };
    }

    let host = this.options.host ?? "127.0.0.1";
    let port = overridePort ?? this.options.port;

    if (port === undefined) {
      try {
        const { config } = await this.getFreshConfig();
        host = this.options.host ?? config.daemon.host;
        port = config.daemon.port;
      } catch {
        port = 4318;
      }
    }

    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
      throw new Error(
        `Refusing to bind LOA daemon to non-loopback address "${host}". Use 127.0.0.1 or localhost.`
      );
    }

    const server = http.createServer((req, res) => {
      void this.handleRequest(req, res).catch((err) => {
        if (!res.headersSent) {
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : String(err),
          });
        } else {
          res.end();
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        server.off("error", reject);
        resolve();
      });
    });

    const address = server.address() as AddressInfo | null;
    if (!address) {
      throw new Error("Failed to resolve daemon bind address.");
    }

    this.server = server;
    this.boundHost = host;
    this.boundPort = address.port;
    this.startedAtMs = Date.now();
    this.gateway.attachToExternalServer(this.baseUrl);
    await this.refreshStaticRoutes();

    return { host: this.boundHost, port: this.boundPort, baseUrl: this.baseUrl };
  }

  async stop(): Promise<void> {
    this.gateway.tokens.revokeAll();
    this.gateway.staticRoutes.clear();
    this.gateway.detachExternalServer();
    const server = this.server;
    this.server = null;
    this.boundPort = null;
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isLoopbackHostHeader(req.headers.host)) {
      sendJson(res, 403, { error: "Forbidden host header (loopback only)." });
      return;
    }

    const reqUrl = new URL(req.url ?? "/", this.baseUrl);
    const pathname = reqUrl.pathname;
    const method = (req.method ?? "GET").toUpperCase();

    // 1. Health endpoint
    if (pathname === "/health") {
      applyLoopbackCorsHeaders(req, res, this.port);
      sendJson(res, 200, {
        status: "ok",
        version: LOA_VERSION,
        pid: process.pid,
        uptimeSec: Math.floor((Date.now() - this.startedAtMs) / 1000),
        activeGrants: this.gateway.tokens.activeCount,
        staticRoutes: this.gateway.staticRoutes.count,
      });
      return;
    }

    // 2. Gateway proxy routes: /r/(openai|anthropic)/* & /s/<tool>/(openai|anthropic)/*
    if (pathname.startsWith("/r/") || pathname.startsWith("/s/")) {
      const handled = await this.gateway.handleProxyRequest(req, res);
      if (handled) return;
    }

    // 3. Streamable HTTP MCP endpoint: /mcp
    if (pathname === "/mcp") {
      await this.mcpHandler(req, res);
      return;
    }

    // 4. Management REST API: /api/*
    if (pathname.startsWith("/api/")) {
      applyLoopbackCorsHeaders(req, res, this.port);
      if (method === "OPTIONS") {
        if (!isAllowedOrigin(req.headers.origin, this.port)) {
          sendJson(res, 403, { error: "Cross-origin preflight rejected." });
          return;
        }
        res.writeHead(204);
        res.end();
        return;
      }
      if (method !== "GET" && method !== "HEAD" && !isAllowedOrigin(req.headers.origin, this.port)) {
        sendJson(res, 403, { error: "Cross-origin state-changing request rejected." });
        return;
      }
      await this.handleApiRequest(req, res, method, pathname, reqUrl);
      return;
    }

    // 5. Local Web Control Panel static files
    await this.serveUiStatic(res, pathname);
  }

  private async handleApiRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    method: string,
    pathname: string,
    reqUrl: URL
  ): Promise<void> {
    try {
      // GET /api/overview
      if (method === "GET" && pathname === "/api/overview") {
        const { config, path: cfgPath } = await this.getFreshConfig();
        const [quotas, tools, localUsageMap, recentRuns, staticState, primaryTools, secretChecks] =
          await Promise.all([
            getQuotaSummaries(config, this.secretResolver, this.ledger, { refresh: false }),
            this.toolRegistry.detectAll(config),
            this.ledger.summarize(),
            this.ledger.listAgentRuns({ limit: 5 }),
            loadStaticProfilesState(this.options.staticProfilesStatePath),
            inspectPrimaryTools(config),
            Promise.all(
              Object.entries(config.subscriptions).map(async ([id, sub]) => [
                id,
                await this.secretResolver.check(sub.auth.secret_ref),
              ] as const)
            ),
          ]);

        const secretBySub = new Map(secretChecks);

        const totals = Object.values(localUsageMap).reduce(
          (acc, u) => ({
            requests: acc.requests + u.requests,
            succeeded: acc.succeeded + u.succeeded,
            failed: acc.failed + u.failed,
            inputTokens: acc.inputTokens + u.inputTokens,
            outputTokens: acc.outputTokens + u.outputTokens,
            totalTokens: acc.totalTokens + u.totalTokens,
            generatedImages: acc.generatedImages + u.generatedImages,
          }),
          {
            requests: 0,
            succeeded: 0,
            failed: 0,
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            generatedImages: 0,
          }
        );

        const enrichedQuotas = quotas.map((q) => {
          const sub = config.subscriptions[q.subscriptionId];
          const secretStatus = secretBySub.get(q.subscriptionId);
          return {
            ...q,
            enabled: sub?.enabled ?? true,
            secretRef: sub?.auth.secret_ref ?? "",
            secretStatus: secretStatus ?? { available: false, detail: "unknown" },
            health: normalizeQuotaHealth(q, "coding"),
          };
        });

        sendJson(res, 200, {
          version: LOA_VERSION,
          daemon: {
            pid: process.pid,
            baseUrl: this.baseUrl,
            uptimeSec: Math.floor((Date.now() - this.startedAtMs) / 1000),
            activeGrants: this.gateway.tokens.activeCount,
            staticRoutes: this.gateway.staticRoutes.count,
          },
          configPath: cfgPath,
          ledgerPath: this.ledger.path,
          ledgerBackend: this.ledger.backend,
          primaryTool: config.primary_tool,
          primaryTools,
          totals,
          quotas: enrichedQuotas,
          tools,
          staticProfiles: maskStaticProfiles(staticState.profiles),
          recentRuns,
        });
        return;
      }

      // GET /api/primary-tools
      if (method === "GET" && pathname === "/api/primary-tools") {
        const { config } = await this.getFreshConfig();
        const primaryTools = await inspectPrimaryTools(config);
        sendJson(res, 200, { primaryTools, configuredPrimary: config.primary_tool });
        return;
      }

      // GET /api/quotas
      if (method === "GET" && pathname === "/api/quotas") {
        const { config } = await this.getFreshConfig();
        const refresh = reqUrl.searchParams.get("refresh") === "1" || reqUrl.searchParams.get("refresh") === "true";
        const subscription = reqUrl.searchParams.get("subscription") || undefined;
        const quotas = await getQuotaSummaries(config, this.secretResolver, this.ledger, {
          subscription,
          refresh,
        });
        sendJson(res, 200, {
          quotas: quotas.map((q) => ({
            ...q,
            health: normalizeQuotaHealth(q, "coding"),
          })),
        });
        return;
      }

      // GET /api/subscriptions
      if (method === "GET" && pathname === "/api/subscriptions") {
        const { config } = await this.getFreshConfig();
        const items = [];
        for (const [id, sub] of Object.entries(config.subscriptions)) {
          const secret = await this.secretResolver.check(sub.auth.secret_ref);
          items.push({
            id,
            ...sub,
            secretStatus: secret,
          });
        }
        sendJson(res, 200, { subscriptions: items });
        return;
      }

      // PUT /api/subscriptions/:id
      const subMatch = /^\/api\/subscriptions\/([^/]+)$/.exec(pathname);
      if (subMatch && method === "PUT") {
        const subId = decodeURIComponent(subMatch[1]!);
        if (!/^[a-zA-Z0-9._-]+$/.test(subId)) {
          sendJson(res, 400, { error: "Invalid subscription ID format." });
          return;
        }
        const body = await readJsonBody(req);
        const parsed = SubscriptionConfigSchema.safeParse(body);
        if (!parsed.success) {
          sendJson(res, 400, {
            error: "Invalid subscription config",
            issues: parsed.error.issues,
          });
          return;
        }
        const { config, path: cfgPath } = await this.getFreshConfig();
        config.subscriptions[subId] = parsed.data;
        await saveConfig(config, cfgPath);
        await this.refreshStaticRoutes();
        sendJson(res, 200, { ok: true, id: subId, subscription: parsed.data });
        return;
      }

      // DELETE /api/subscriptions/:id
      if (subMatch && method === "DELETE") {
        const subId = decodeURIComponent(subMatch[1]!);
        const { config, path: cfgPath } = await this.getFreshConfig();
        if (!config.subscriptions[subId]) {
          sendJson(res, 404, { error: `Subscription "${subId}" not found.` });
          return;
        }
        delete config.subscriptions[subId];
        await saveConfig(config, cfgPath);
        await this.refreshStaticRoutes();
        sendJson(res, 200, { ok: true, deleted: subId });
        return;
      }

      // POST /api/subscriptions/:id/test
      const subTestMatch = /^\/api\/subscriptions\/([^/]+)\/test$/.exec(pathname);
      if (subTestMatch && method === "POST") {
        const subId = decodeURIComponent(subTestMatch[1]!);
        const { config } = await this.getFreshConfig();
        const sub = config.subscriptions[subId];
        if (!sub) {
          sendJson(res, 404, { error: `Provider "${subId}" not found.` });
          return;
        }
        let apiKey: string;
        try {
          apiKey = await this.secretResolver.resolve(sub.auth.secret_ref);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
          return;
        }
        const protocol: "openai" | "anthropic" = sub.endpoints.openai
          ? "openai"
          : sub.endpoints.anthropic
            ? "anthropic"
            : "openai";
        const baseUrl =
          protocol === "openai"
            ? sub.endpoints.openai
            : sub.endpoints.anthropic;
        if (!baseUrl) {
          sendJson(res, 400, { ok: false, error: "Provider has no testable OpenAI or Anthropic endpoint." });
          return;
        }
        const testModelId = sub.models[0]?.id;
        const result = await probeProviderEndpoint({
          protocol,
          baseUrl,
          apiKey,
          modelId: testModelId,
        });
        sendJson(res, 200, result);
        return;
      }

      // POST /api/providers/fetch-models
      if (method === "POST" && pathname === "/api/providers/fetch-models") {
        const body = await readJsonBody(req);
        const parsed = FetchModelsBodySchema.safeParse(body);
        if (!parsed.success) {
          sendJson(res, 400, { error: "Invalid fetch-models payload", issues: parsed.error.issues });
          return;
        }

        let protocol = parsed.data.protocol;
        let baseUrl = parsed.data.baseUrl;
        let apiKey = parsed.data.apiKey;

        if (parsed.data.subscriptionId) {
          const { config } = await this.getFreshConfig();
          const sub = config.subscriptions[parsed.data.subscriptionId];
          if (sub) {
            if (!baseUrl) {
              if (protocol === "anthropic" && sub.endpoints.anthropic) {
                baseUrl = sub.endpoints.anthropic;
              } else if (sub.endpoints.openai) {
                baseUrl = sub.endpoints.openai;
                protocol = "openai";
              } else if (sub.endpoints.anthropic) {
                baseUrl = sub.endpoints.anthropic;
                protocol = "anthropic";
              }
            }
            if (!apiKey) {
              try {
                apiKey = await this.secretResolver.resolve(sub.auth.secret_ref);
              } catch (err) {
                sendJson(res, 400, {
                  ok: false,
                  error: err instanceof Error ? err.message : String(err),
                });
                return;
              }
            }
          }
        }

        if (!baseUrl || !apiKey) {
          sendJson(res, 400, {
            ok: false,
            error: "Base URL and API key are required to fetch models.",
          });
          return;
        }

        const effectiveProtocol = protocol ?? "openai";
        const result = await fetchRemoteModelIds({
          protocol: effectiveProtocol,
          baseUrl,
          apiKey,
        });
        sendJson(res, result.ok ? 200 : 502, result);
        return;
      }

      // POST /api/secrets
      if (method === "POST" && pathname === "/api/secrets") {
        const body = await readJsonBody(req);
        const parsed = SetSecretBodySchema.safeParse(body);
        if (!parsed.success) {
          sendJson(res, 400, { error: "Invalid secret payload", issues: parsed.error.issues });
          return;
        }
        await setMacKeychainSecret(parsed.data.service, parsed.data.account, parsed.data.value);
        sendJson(res, 200, {
          ok: true,
          secretRef: `keychain:${parsed.data.service}/${parsed.data.account}`,
        });
        return;
      }

      // GET /api/route
      if (method === "GET" && pathname === "/api/route") {
        const { config } = await this.getFreshConfig();
        const capRaw = reqUrl.searchParams.get("capability") || "coding";
        const capParsed = CapabilitySchema.safeParse(capRaw);
        if (!capParsed.success) {
          sendJson(res, 400, { error: `Invalid capability "${capRaw}".` });
          return;
        }
        const toolId = reqUrl.searchParams.get("tool") || undefined;
        const subscription = reqUrl.searchParams.get("subscription") || "auto";
        const model = reqUrl.searchParams.get("model") || "auto";
        const refreshQuota = reqUrl.searchParams.get("refresh") === "1";

        let toolSupportedProtocols;
        let toolPreferredProtocol;
        if (toolId) {
          const adapter = this.toolRegistry.get(toolId);
          if (!adapter) {
            sendJson(res, 400, { error: `Unknown tool "${toolId}".` });
            return;
          }
          toolSupportedProtocols = adapter.supportedProtocols();
          toolPreferredProtocol = config.tools[toolId]?.preferred_protocol;
        }

        try {
          const decision = await selectOptimalRoute(config, this.secretResolver, this.ledger, {
            capability: capParsed.data,
            subscription,
            model,
            toolSupportedProtocols,
            toolPreferredProtocol,
            refreshQuota,
          });
          sendJson(res, 200, decision);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (message.startsWith("No eligible route found")) {
            sendJson(res, 200, {
              autoSelected: subscription === "auto" || model === "auto",
              selected: null,
              fallbacks: [],
              candidates: [],
              error: message,
            });
          } else {
            throw err;
          }
        }
        return;
      }

      // GET /api/tools
      if (method === "GET" && pathname === "/api/tools") {
        const { config } = await this.getFreshConfig();
        const [tools, staticState] = await Promise.all([
          this.toolRegistry.detectAll(config),
          loadStaticProfilesState(this.options.staticProfilesStatePath),
        ]);
        sendJson(res, 200, {
          tools,
          staticProfiles: maskStaticProfiles(staticState.profiles),
        });
        return;
      }

      // GET /api/tools/:id/config-preview
      const toolPreviewMatch = /^\/api\/tools\/([^/]+)\/config-preview$/.exec(pathname);
      if (toolPreviewMatch && method === "GET") {
        const toolId = decodeURIComponent(toolPreviewMatch[1]!);
        if (!this.toolRegistry.get(toolId)) {
          sendJson(res, 400, { error: `Unknown tool "${toolId}".` });
          return;
        }
        const preview = await inspectToolConfigPreview(toolId);
        sendJson(res, 200, preview);
        return;
      }

      // POST /api/tools/:id/static-profile
      const toolStaticMatch = /^\/api\/tools\/([^/]+)\/static-profile$/.exec(pathname);
      if (toolStaticMatch && method === "POST") {
        const toolId = decodeURIComponent(toolStaticMatch[1]!);
        const body = await readJsonBody(req);
        const parsed = ApplyStaticProfileBodySchema.safeParse(body);
        if (!parsed.success) {
          sendJson(res, 400, { error: "Invalid static profile payload", issues: parsed.error.issues });
          return;
        }
        const { config } = await this.getFreshConfig();
        const result = await applyStaticProfile(
          {
            toolId,
            subscriptionId: parsed.data.subscriptionId,
            modelId: parsed.data.modelId,
            mode: parsed.data.mode,
            daemonBaseUrl: this.baseUrl,
            stateFilePath: this.options.staticProfilesStatePath,
          },
          {
            config,
            secretResolver: this.secretResolver,
            toolRegistry: this.toolRegistry,
            staticRoutes: this.gateway.staticRoutes,
          }
        );
        sendJson(res, 200, {
          ok: true,
          profile: maskSingleStaticProfile(result.entry),
          warning: result.warning,
        });
        return;
      }

      // DELETE /api/tools/:id/static-profile
      if (toolStaticMatch && method === "DELETE") {
        const toolId = decodeURIComponent(toolStaticMatch[1]!);
        const { config } = await this.getFreshConfig();
        const result = await restoreStaticProfile(toolId, {
          stateFilePath: this.options.staticProfilesStatePath,
          config,
          staticRoutes: this.gateway.staticRoutes,
        });
        sendJson(res, 200, { ok: true, restored: result });
        return;
      }

      // GET /api/runs
      if (method === "GET" && pathname === "/api/runs") {
        const rawLimit = Number(reqUrl.searchParams.get("limit") ?? 30);
        const limit = Math.max(1, Math.min(500, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 30));
        const tool = reqUrl.searchParams.get("tool") || undefined;
        const subscription = reqUrl.searchParams.get("subscription") || undefined;
        const runs = await this.ledger.listAgentRuns({ limit, tool, subscription });
        sendJson(res, 200, { runs });
        return;
      }

      // GET /api/runs/:runId/log
      const runLogMatch = /^\/api\/runs\/([^/]+)\/log$/.exec(pathname);
      if (runLogMatch && method === "GET") {
        const runId = decodeURIComponent(runLogMatch[1]!);
        const run = await this.ledger.getAgentRun(runId);
        if (!run) {
          sendJson(res, 404, { error: `Run "${runId}" not found.` });
          return;
        }
        const resolvedLogPath = run.logPath ? path.resolve(expandHome(run.logPath)) : "";
        let content: string | null = null;
        let logAvailable = false;
        let logError: string | undefined;
        if (resolvedLogPath) {
          try {
            content = await fsp.readFile(resolvedLogPath, "utf8");
            logAvailable = true;
          } catch (err) {
            const code = (err as NodeJS.ErrnoException).code;
            logError = code === "ENOENT" ? "ENOENT" : err instanceof Error ? err.message : String(err);
          }
        } else {
          logError = "MISSING_PATH";
        }
        sendJson(res, 200, {
          runId,
          logPath: resolvedLogPath || run.logPath,
          logAvailable,
          logError,
          content: content ?? run.summary ?? "",
          run,
        });
        return;
      }

      // GET /api/runs/:runId
      const runMatch = /^\/api\/runs\/([^/]+)$/.exec(pathname);
      if (runMatch && method === "GET") {
        const runId = decodeURIComponent(runMatch[1]!);
        const run = await this.ledger.getAgentRun(runId);
        if (!run) {
          sendJson(res, 404, { error: `Run "${runId}" not found.` });
          return;
        }
        sendJson(res, 200, { run });
        return;
      }

      // GET /api/usage
      if (method === "GET" && pathname === "/api/usage") {
        const rawLimit = Number(reqUrl.searchParams.get("limit") ?? 50);
        const limit = Math.max(1, Math.min(500, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 50));
        const subscriptionId = reqUrl.searchParams.get("subscription") || undefined;
        const records = await this.ledger.listRecentUsage({ limit, subscriptionId });
        const summary = await this.ledger.summarize(subscriptionId);
        sendJson(res, 200, { records, summary });
        return;
      }

      // POST /api/sync-primary
      if (method === "POST" && pathname === "/api/sync-primary") {
        const body = await readJsonBody(req);
        const parsed = SyncPrimaryBodySchema.safeParse(body);
        if (!parsed.success) {
          sendJson(res, 400, { error: "Invalid sync-primary payload", issues: parsed.error.issues });
          return;
        }
        const { config, path: cfgPath } = await this.getFreshConfig();
        const detectedTools = await this.toolRegistry.detectAll(config);
        const spawnSpec = getSelfSpawnSpec(this.options.cliScriptPath ?? process.argv[1]);
        const mcpArgs = [...spawnSpec.prefixArgs, "mcp"];
        if (this.options.configPath) {
          mcpArgs.push("--config", cfgPath);
        }

        const result = await syncPrimaryTool(parsed.data.target, config, detectedTools, {
          transport: parsed.data.transport,
          command: spawnSpec.command,
          args: mcpArgs,
          timeout: 360000,
          httpUrl: `${this.baseUrl}/mcp`,
        });

        if (
          config.primary_tool.name !== parsed.data.target ||
          config.primary_tool.transport !== parsed.data.transport
        ) {
          config.primary_tool.name = parsed.data.target;
          config.primary_tool.transport = parsed.data.transport;
          await saveConfig(config, cfgPath);
        }

        sendJson(res, 200, { ok: true, result });
        return;
      }

      // DELETE /api/primary-tools/:target
      const primaryDeleteMatch = /^\/api\/primary-tools\/([^/]+)$/.exec(pathname);
      if (primaryDeleteMatch && method === "DELETE") {
        const rawTarget = decodeURIComponent(primaryDeleteMatch[1]!);
        const parsed = PrimaryToolTargetSchema.safeParse(rawTarget);
        if (!parsed.success) {
          sendJson(res, 400, { error: `Unknown primary tool "${rawTarget}".` });
          return;
        }
        const { config, path: cfgPath } = await this.getFreshConfig();
        const result = await unsyncPrimaryTool(parsed.data, config);

        if (config.primary_tool.name === parsed.data) {
          const remaining = (await inspectPrimaryTools(config)).find((item) => item.mcpSynced);
          if (remaining && remaining.id !== config.primary_tool.name) {
            config.primary_tool.name = remaining.id;
            await saveConfig(config, cfgPath);
          }
        }

        sendJson(res, 200, { ok: true, result });
        return;
      }

      // GET /api/system
      if (method === "GET" && pathname === "/api/system") {
        const installInfo = detectInstallMethod(this.options.cliScriptPath ?? process.argv[1] ?? "");
        sendJson(res, 200, {
          version: LOA_VERSION,
          nodeVersion: process.version,
          platform: process.platform,
          arch: process.arch,
          pid: process.pid,
          baseUrl: this.baseUrl,
          mcpHttpUrl: `${this.baseUrl}/mcp`,
          uptimeSec: Math.floor((Date.now() - this.startedAtMs) / 1000),
          install: installInfo,
          launchAgent: {
            installed: fs.existsSync(getLaunchAgentPath()),
            path: getLaunchAgentPath(),
          },
        });
        return;
      }

      // GET /api/update-check
      if (method === "GET" && pathname === "/api/update-check") {
        const check = await checkForUpdates({
          entryFilePath: this.options.cliScriptPath ?? process.argv[1] ?? "",
        });
        sendJson(res, 200, check);
        return;
      }

      sendJson(res, 404, { error: `Unknown API route: ${method} ${pathname}` });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async serveUiStatic(res: http.ServerResponse, pathname: string): Promise<void> {
    const cleanRel =
      pathname === "/"
        ? "index.html"
        : pathname === "/favicon.ico"
          ? "favicon.svg"
          : pathname.replace(/^\/+/, "");
    const resolved = path.resolve(this.uiDir, cleanRel);
    const rootResolved = path.resolve(this.uiDir);

    if (!resolved.startsWith(rootResolved + path.sep) && resolved !== rootResolved) {
      sendJson(res, 403, { error: "Forbidden path." });
      return;
    }

    let targetFile = resolved;
    let foundOnDisk = false;
    try {
      const stat = await fsp.stat(targetFile);
      if (stat.isDirectory()) {
        targetFile = path.join(targetFile, "index.html");
      }
      foundOnDisk = true;
    } catch {
      if (!path.extname(cleanRel)) {
        const spaIndex = path.join(rootResolved, "index.html");
        if (fs.existsSync(spaIndex)) {
          targetFile = spaIndex;
          foundOnDisk = true;
        }
      }
    }

    if (foundOnDisk) {
      try {
        const content = await fsp.readFile(targetFile);
        const ext = path.extname(targetFile).toLowerCase();
        res.writeHead(200, {
          "content-type": MIME_TYPES[ext] ?? "application/octet-stream",
          "content-length": content.length,
          "cache-control": ext === ".html" ? "no-cache" : "public, max-age=300",
        });
        res.end(content);
        return;
      } catch {
        // Fall through to embedded SEA assets
      }
    }

    // Fallback to embedded SEA UI assets when running as a standalone native binary
    const seaKey = `ui/${cleanRel}`;
    const embedded =
      readEmbeddedAsset(seaKey) ??
      (!path.extname(cleanRel) ? readEmbeddedAsset("ui/index.html") : undefined);
    if (embedded) {
      const ext = path.extname(cleanRel) ? path.extname(cleanRel).toLowerCase() : ".html";
      res.writeHead(200, {
        "content-type": MIME_TYPES[ext] ?? "application/octet-stream",
        "content-length": embedded.length,
        "cache-control": ext === ".html" ? "no-cache" : "public, max-age=300",
      });
      res.end(embedded);
      return;
    }

    sendJson(res, 404, { error: `Asset not found: ${pathname}` });
  }
}

function maskSingleStaticProfile<T extends { staticToken?: string }>(entry: T): Omit<T, "staticToken"> & { hasStaticToken: boolean } {
  const { staticToken, ...rest } = entry;
  return {
    ...rest,
    hasStaticToken: Boolean(staticToken),
  };
}

function maskStaticProfiles<T extends { staticToken?: string }>(
  profiles: Record<string, T>
): Record<string, Omit<T, "staticToken"> & { hasStaticToken: boolean }> {
  const out: Record<string, Omit<T, "staticToken"> & { hasStaticToken: boolean }> = {};
  for (const [k, v] of Object.entries(profiles)) {
    out[k] = maskSingleStaticProfile(v);
  }
  return out;
}

const PRIMARY_TOOL_TARGETS: PrimaryToolTarget[] = [
  "antigravity",
  "cursor",
  "claude-code",
  "claude-desktop",
];

interface PrimaryToolStatusItem {
  id: PrimaryToolTarget;
  mcpConfigPath: string;
  mcpSynced: boolean;
  transport: "stdio" | "http" | null;
  skillPath?: string;
  skillSynced?: boolean;
  detected: boolean;
}

async function inspectPrimaryTools(config: LoaConfig): Promise<PrimaryToolStatusItem[]> {
  return Promise.all(
    PRIMARY_TOOL_TARGETS.map(async (target) => {
      const mcpConfigPath = getDefaultPrimaryMcpConfigPath(target, config);
      let mcpSynced = false;
      let transport: "stdio" | "http" | null = null;
      let detected = false;

      try {
        await fsp.access(path.dirname(mcpConfigPath));
        detected = true;
      } catch {
        detected = false;
      }

      try {
        const raw = await fsp.readFile(mcpConfigPath, "utf8");
        detected = true;
        const parsed = JSON.parse(raw) as {
          mcpServers?: Record<string, { serverUrl?: string; url?: string }>;
        };
        const loaEntry = parsed?.mcpServers?.["loa"];
        if (loaEntry && typeof loaEntry === "object") {
          mcpSynced = true;
          transport = loaEntry.serverUrl || loaEntry.url ? "http" : "stdio";
        }
      } catch {
        // Config missing or unreadable
      }

      if (target === "antigravity") {
        const skillPath = path.resolve(expandHome(config.primary_tool.skill_path));
        let skillSynced = false;
        try {
          await fsp.access(skillPath);
          skillSynced = true;
        } catch {
          skillSynced = false;
        }
        return {
          id: target,
          mcpConfigPath,
          mcpSynced,
          transport,
          skillPath,
          skillSynced,
          detected,
        };
      }

      return {
        id: target,
        mcpConfigPath,
        mcpSynced,
        transport,
        detected,
      };
    })
  );
}

function buildModelsUrls(baseUrl: string, protocol: "openai" | "anthropic"): string[] {
  const clean = baseUrl.replace(/\/+$/, "");
  if (protocol === "anthropic") {
    return clean.endsWith("/v1") ? [`${clean}/models`] : [`${clean}/v1/models`, `${clean}/models`];
  }
  return clean.endsWith("/v1") || /\/v\d+$/.test(clean)
    ? [`${clean}/models`]
    : [`${clean}/models`, `${clean}/v1/models`];
}

function buildAuthHeaders(protocol: "openai" | "anthropic", apiKey: string): Record<string, string> {
  if (protocol === "anthropic") {
    return {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      accept: "application/json",
    };
  }
  return {
    authorization: `Bearer ${apiKey}`,
    accept: "application/json",
  };
}

function extractModelIdsFromPayload(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  const list = Array.isArray(obj["data"])
    ? obj["data"]
    : Array.isArray(obj["models"])
      ? obj["models"]
      : Array.isArray(payload)
        ? payload
        : [];
  const ids = new Set<string>();
  for (const item of list) {
    if (typeof item === "string" && item.trim()) {
      ids.add(item.trim());
    } else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const rawId = rec["id"] ?? rec["name"] ?? rec["model"];
      if (typeof rawId === "string" && rawId.trim()) {
        ids.add(rawId.trim().replace(/^models\//, ""));
      }
    }
  }
  return Array.from(ids).sort((a, b) => a.localeCompare(b));
}

async function fetchRemoteModelIds(input: {
  protocol: "openai" | "anthropic";
  baseUrl: string;
  apiKey: string;
}): Promise<{
  ok: boolean;
  latencyMs: number;
  endpoint: string;
  models: string[];
  error?: string;
}> {
  const candidates = buildModelsUrls(input.baseUrl, input.protocol);
  const headers = buildAuthHeaders(input.protocol, input.apiKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  const startedAt = Date.now();

  try {
    let lastError = "Failed to fetch models.";
    let lastUrl = candidates[0] ?? input.baseUrl;

    for (const url of candidates) {
      lastUrl = url;
      try {
        const res = await fetch(url, { method: "GET", headers, signal: controller.signal });
        const latencyMs = Date.now() - startedAt;
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            latencyMs,
            endpoint: url,
            models: [],
            error: `Authentication failed (HTTP ${res.status}). Check your API key.`,
          };
        }
        if (!res.ok) {
          lastError = `HTTP ${res.status} from ${url}`;
          continue;
        }
        const json = await res.json().catch(() => null);
        const models = extractModelIdsFromPayload(json);
        return {
          ok: true,
          latencyMs,
          endpoint: url,
          models,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      endpoint: lastUrl,
      models: [],
      error: lastError,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function probeProviderEndpoint(input: {
  protocol: "openai" | "anthropic";
  baseUrl: string;
  apiKey: string;
  modelId?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  latencyMs: number;
  endpoint: string;
  protocol: "openai" | "anthropic";
  modelCount?: number;
  error?: string;
}> {
  const modelsRes = await fetchRemoteModelIds(input);
  if (modelsRes.ok) {
    return {
      ok: true,
      status: 200,
      latencyMs: modelsRes.latencyMs,
      endpoint: modelsRes.endpoint,
      protocol: input.protocol,
      modelCount: modelsRes.models.length,
    };
  }

  // If authentication explicitly failed, return immediately without sending a completion
  if (modelsRes.error && /HTTP 401|HTTP 403/i.test(modelsRes.error)) {
    return {
      ok: false,
      status: modelsRes.error.includes("401") ? 401 : 403,
      latencyMs: modelsRes.latencyMs,
      endpoint: modelsRes.endpoint,
      protocol: input.protocol,
      error: modelsRes.error,
    };
  }

  // Some providers (e.g. coding/agent plan endpoints) don't expose /models — try a tiny 1-token probe
  if (input.modelId) {
    const clean = input.baseUrl.replace(/\/+$/, "");
    const probeUrl =
      input.protocol === "anthropic"
        ? clean.endsWith("/v1")
          ? `${clean}/messages`
          : `${clean}/v1/messages`
        : `${clean}/chat/completions`;
    const headers: Record<string, string> = {
      ...buildAuthHeaders(input.protocol, input.apiKey),
      "content-type": "application/json",
    };
    const payload =
      input.protocol === "anthropic"
        ? {
            model: input.modelId,
            max_tokens: 1,
            messages: [{ role: "user", content: "ping" }],
          }
        : {
            model: input.modelId,
            max_tokens: 1,
            messages: [{ role: "user", content: "ping" }],
          };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const startedAt = Date.now();
    try {
      const res = await fetch(probeUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const latencyMs = Date.now() - startedAt;
      if (res.ok) {
        return {
          ok: true,
          status: res.status,
          latencyMs,
          endpoint: probeUrl,
          protocol: input.protocol,
        };
      }
      const errText = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        latencyMs,
        endpoint: probeUrl,
        protocol: input.protocol,
        error: `HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        endpoint: probeUrl,
        protocol: input.protocol,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    latencyMs: modelsRes.latencyMs,
    endpoint: modelsRes.endpoint,
    protocol: input.protocol,
    error: modelsRes.error ?? "Endpoint probe failed.",
  };
}
