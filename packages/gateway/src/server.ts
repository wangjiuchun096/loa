import http from "node:http";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import type { SecretResolver, UsageLedger, WireProtocol } from "@loa-ai/core";
import { EphemeralTokenRegistry, type EphemeralRouteGrant } from "./tokens.js";
import { extractUsageFromJsonObject, extractUsageFromSseBuffer } from "./usage-parser.js";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

function readRequestBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function extractBearerToken(headerValue: string | string[] | undefined): string | undefined {
  const val = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!val) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(val.trim());
  return match?.[1]?.trim();
}

function extractEphemeralToken(
  req: http.IncomingMessage,
  protocol: WireProtocol
): string | undefined {
  if (protocol === "anthropic") {
    const apiKey = req.headers["x-api-key"];
    const first = Array.isArray(apiKey) ? apiKey[0] : apiKey;
    if (first && first.trim().length > 0) {
      return first.trim();
    }
  }
  return extractBearerToken(req.headers["authorization"]);
}

function sendJsonError(res: http.ServerResponse, status: number, message: string): void {
  const body = JSON.stringify({ error: { message, type: "loa_gateway_error" } });
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function lockModelInBody(rawBody: Buffer, contentType: string | undefined, lockedModelId: string): Buffer {
  if (rawBody.length === 0 || !contentType?.toLowerCase().includes("application/json")) {
    return rawBody;
  }
  try {
    const parsed = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "model" in parsed) {
      parsed["model"] = lockedModelId;
      return Buffer.from(JSON.stringify(parsed), "utf8");
    }
  } catch {
    // Non-JSON body; forward unmodified
  }
  return rawBody;
}

export function buildUpstreamUrl(
  upstreamBaseUrl: string,
  protocol: WireProtocol,
  upstreamSuffix: string
): string {
  const base = upstreamBaseUrl.replace(/\/+$/, "");
  let suffix = upstreamSuffix;

  if (protocol === "anthropic") {
    const baseEndsWithV1 = /\/v1$/i.test(base);
    if (!baseEndsWithV1 && /^\/messages(\?|$)/.test(suffix)) {
      suffix = `/v1${suffix}`;
    } else if (baseEndsWithV1 && /^\/v1(\/|$)/.test(suffix)) {
      suffix = suffix.slice(3);
    }
  } else if (protocol === "openai") {
    const baseHasVersion = /\/v\d+$/i.test(base);
    if (baseHasVersion && /^\/v1(\/|$)/.test(suffix)) {
      suffix = suffix.slice(3);
    }
  }

  return `${base}${suffix}`;
}

export interface LocalGatewayDeps {
  secretResolver: SecretResolver;
  ledger: UsageLedger;
  tokenRegistry?: EphemeralTokenRegistry;
}

export class LocalGatewayServer {
  readonly tokens: EphemeralTokenRegistry;
  private server: http.Server | null = null;
  private boundPort: number | null = null;

  constructor(private readonly deps: LocalGatewayDeps) {
    this.tokens = deps.tokenRegistry ?? new EphemeralTokenRegistry();
  }

  get isRunning(): boolean {
    return this.server !== null && this.boundPort !== null;
  }

  get port(): number {
    if (this.boundPort === null) {
      throw new Error("LocalGatewayServer has not been started.");
    }
    return this.boundPort;
  }

  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  getRouteBaseUrl(protocol: WireProtocol): string {
    return `${this.baseUrl}/r/${protocol}`;
  }

  async start(port = 0): Promise<{ port: number; baseUrl: string }> {
    if (this.server) {
      return { port: this.port, baseUrl: this.baseUrl };
    }

    const server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });

    const address = server.address() as AddressInfo | null;
    if (!address) {
      throw new Error("Failed to resolve bound loopback address.");
    }

    this.server = server;
    this.boundPort = address.port;
    return { port: this.boundPort, baseUrl: this.baseUrl };
  }

  async stop(): Promise<void> {
    this.tokens.revokeAll();
    const server = this.server;
    this.server = null;
    this.boundPort = null;
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");

    if (reqUrl.pathname === "/health") {
      const payload = JSON.stringify({ status: "ok", activeGrants: this.tokens.activeCount });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(payload);
      return;
    }

    const match = /^\/r\/(openai|anthropic)(\/.*)?$/.exec(reqUrl.pathname);
    if (!match) {
      sendJsonError(res, 404, `Unknown gateway route: ${reqUrl.pathname}`);
      return;
    }

    const protocol = match[1] as WireProtocol;
    const subPath = match[2] ?? "";
    const token = extractEphemeralToken(req, protocol);
    if (!token) {
      sendJsonError(res, 401, "Missing LOA ephemeral routing token.");
      return;
    }

    const grant = this.tokens.lookup(token);
    if (!grant) {
      sendJsonError(res, 401, "Invalid or expired LOA ephemeral routing token.");
      return;
    }

    if (grant.allowedProtocol !== protocol) {
      sendJsonError(
        res,
        403,
        `Token is scoped to protocol "${grant.allowedProtocol}", not "${protocol}".`
      );
      return;
    }

    await this.proxyRequest(req, res, grant, protocol, `${subPath}${reqUrl.search}`);
  }

  private async proxyRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    grant: EphemeralRouteGrant,
    protocol: WireProtocol,
    upstreamSuffix: string
  ): Promise<void> {
    const startedAt = Date.now();
    let realKey: string;
    try {
      realKey = await this.deps.secretResolver.resolve(grant.secretRef);
    } catch (err) {
      sendJsonError(
        res,
        500,
        `Failed to resolve subscription credential: ${err instanceof Error ? err.message : String(err)}`
      );
      return;
    }

    const rawBody = await readRequestBody(req);
    const contentType = Array.isArray(req.headers["content-type"])
      ? req.headers["content-type"][0]
      : req.headers["content-type"];
    const outgoingBody = lockModelInBody(rawBody, contentType, grant.modelId);

    const forwardHeaders = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (!value) continue;
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower)) continue;
      if (lower === "authorization" || lower === "x-api-key") continue;
      if (Array.isArray(value)) {
        for (const v of value) forwardHeaders.append(key, v);
      } else {
        forwardHeaders.set(key, value);
      }
    }

    if (protocol === "anthropic") {
      forwardHeaders.set("x-api-key", realKey);
      if (!forwardHeaders.has("anthropic-version")) {
        forwardHeaders.set("anthropic-version", "2023-06-01");
      }
    } else {
      forwardHeaders.set("authorization", `Bearer ${realKey}`);
    }

    const targetUrl = buildUpstreamUrl(grant.upstreamBaseUrl, protocol, upstreamSuffix);
    const method = req.method ?? "POST";
    const hasBody = method !== "GET" && method !== "HEAD" && outgoingBody.length > 0;

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(targetUrl, {
        method,
        headers: forwardHeaders,
        body: hasBody ? outgoingBody : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.recordProxyUsage(grant, protocol, startedAt, "error", 0, 0, 0, msg);
      sendJsonError(res, 502, `Upstream request failed: ${msg}`);
      return;
    }

    const respHeaders: Record<string, string> = {};
    upstreamRes.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower)) return;
      if (lower === "content-encoding") return;
      respHeaders[key] = value;
    });

    res.writeHead(upstreamRes.status, respHeaders);

    const respContentType = upstreamRes.headers.get("content-type") ?? "";
    const isSse = respContentType.toLowerCase().includes("text/event-stream");
    const capturedChunks: Buffer[] = [];
    const MAX_CAPTURE_BYTES = 512 * 1024;
    let capturedSize = 0;

    if (upstreamRes.body) {
      const reader = upstreamRes.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const buf = Buffer.from(value);
          res.write(buf);
          if (capturedSize < MAX_CAPTURE_BYTES) {
            capturedChunks.push(buf);
            capturedSize += buf.length;
          }
        }
      } finally {
        reader.releaseLock();
      }
    }
    res.end();

    const capturedText = Buffer.concat(capturedChunks).toString("utf8");
    const parsedUsage = isSse
      ? extractUsageFromSseBuffer(capturedText)
      : (() => {
          try {
            return extractUsageFromJsonObject(JSON.parse(capturedText));
          } catch {
            return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
          }
        })();

    const status = upstreamRes.ok ? "ok" : "error";
    await this.recordProxyUsage(
      grant,
      protocol,
      startedAt,
      status,
      parsedUsage.inputTokens,
      parsedUsage.outputTokens,
      parsedUsage.totalTokens,
      upstreamRes.ok ? undefined : `Upstream HTTP ${upstreamRes.status}`
    );
  }

  private async recordProxyUsage(
    grant: EphemeralRouteGrant,
    protocol: WireProtocol,
    startedAt: number,
    status: "ok" | "error",
    inputTokens: number,
    outputTokens: number,
    totalTokens: number,
    errorMessage?: string
  ): Promise<void> {
    grant.stats.requests += 1;
    grant.stats.inputTokens += inputTokens;
    grant.stats.outputTokens += outputTokens;
    grant.stats.totalTokens += totalTokens;

    try {
      await this.deps.ledger.append({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        runId: grant.runId,
        kind: "agent_proxy",
        subscriptionId: grant.subscriptionId,
        modelId: grant.modelId,
        toolId: grant.toolId,
        protocol,
        status,
        latencyMs: Date.now() - startedAt,
        inputTokens,
        outputTokens,
        totalTokens,
        generatedImages: 0,
        errorMessage,
      });
    } catch {
      // Usage ledger write failures must not crash active proxy traffic
    }
  }
}
