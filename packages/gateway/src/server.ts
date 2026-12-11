import http from "node:http";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import type { SecretResolver, UsageLedger, WireProtocol } from "@loa-ai/core";
import {
  EphemeralTokenRegistry,
  StaticRouteRegistry,
  type EphemeralRouteGrant,
  type StaticRouteBinding,
  type UpstreamRouteTarget,
} from "./tokens.js";
import {
  ProtocolTranslatorRegistry,
  type ProtocolTranslator,
} from "./translator.js";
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

const RETRYABLE_UPSTREAM_STATUSES = new Set([429, 500, 502, 503, 504]);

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
  staticRoutes?: StaticRouteRegistry;
  translators?: ProtocolTranslatorRegistry;
}

export class LocalGatewayServer {
  readonly tokens: EphemeralTokenRegistry;
  readonly staticRoutes: StaticRouteRegistry;
  readonly translators: ProtocolTranslatorRegistry;
  private server: http.Server | null = null;
  private boundPort: number | null = null;
  private externalBaseUrl: string | null = null;

  constructor(private readonly deps: LocalGatewayDeps) {
    this.tokens = deps.tokenRegistry ?? new EphemeralTokenRegistry();
    this.staticRoutes = deps.staticRoutes ?? new StaticRouteRegistry();
    this.translators = deps.translators ?? new ProtocolTranslatorRegistry();
  }

  /**
   * Mount this gateway onto an externally managed HTTP server (e.g. `loa daemon`).
   */
  attachToExternalServer(baseUrl: string): void {
    this.externalBaseUrl = baseUrl.replace(/\/+$/, "");
  }

  detachExternalServer(): void {
    this.externalBaseUrl = null;
  }

  get isRunning(): boolean {
    return (this.server !== null && this.boundPort !== null) || this.externalBaseUrl !== null;
  }

  get port(): number {
    if (this.boundPort !== null) {
      return this.boundPort;
    }
    if (this.externalBaseUrl) {
      return Number(new URL(this.externalBaseUrl).port) || 80;
    }
    throw new Error("LocalGatewayServer has not been started.");
  }

  get baseUrl(): string {
    if (this.externalBaseUrl) {
      return this.externalBaseUrl;
    }
    return `http://127.0.0.1:${this.port}`;
  }

  getRouteBaseUrl(protocol: WireProtocol): string {
    return `${this.baseUrl}/r/${protocol}`;
  }

  getStaticRouteBaseUrl(toolId: string, protocol: WireProtocol): string {
    return `${this.baseUrl}/s/${encodeURIComponent(toolId)}/${protocol}`;
  }

  async start(port = 0): Promise<{ port: number; baseUrl: string }> {
    if (this.externalBaseUrl) {
      return { port: this.port, baseUrl: this.externalBaseUrl };
    }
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

  /**
   * Handle `/r/(openai|anthropic)/*` ephemeral proxy and `/s/<toolId>/(openai|anthropic)/*` static proxy requests.
   * Returns `true` if the request matched a gateway proxy route and was handled.
   */
  async handleProxyRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<boolean> {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");

    const ephemeralMatch = /^\/r\/(openai|anthropic)(\/.*)?$/.exec(reqUrl.pathname);
    if (ephemeralMatch) {
      const clientProtocol = ephemeralMatch[1] as WireProtocol;
      const subPath = ephemeralMatch[2] ?? "";
      const token = extractEphemeralToken(req, clientProtocol);
      if (!token) {
        sendJsonError(res, 401, "Missing LOA ephemeral routing token.");
        return true;
      }

      const grant = this.tokens.lookup(token);
      if (!grant) {
        sendJsonError(res, 401, "Invalid or expired LOA ephemeral routing token.");
        return true;
      }

      if (grant.allowedProtocol !== clientProtocol) {
        sendJsonError(
          res,
          403,
          `Token is scoped to protocol "${grant.allowedProtocol}", not "${clientProtocol}".`
        );
        return true;
      }

      await this.proxyRequestWithFailover(
        req,
        res,
        grant,
        clientProtocol,
        `${subPath}${reqUrl.search}`,
        "agent_proxy"
      );
      return true;
    }

    const staticMatch = /^\/s\/([^/]+)\/(openai|anthropic)(\/.*)?$/.exec(reqUrl.pathname);
    if (staticMatch) {
      const toolId = decodeURIComponent(staticMatch[1]!);
      const clientProtocol = staticMatch[2] as WireProtocol;
      const subPath = staticMatch[3] ?? "";
      const token = extractEphemeralToken(req, clientProtocol);
      if (!token) {
        sendJsonError(res, 401, "Missing LOA static profile token.");
        return true;
      }

      const binding = this.staticRoutes.lookup(toolId, token);
      if (!binding) {
        sendJsonError(res, 401, `Invalid or inactive LOA static route for tool "${toolId}".`);
        return true;
      }

      if (binding.allowedProtocol !== clientProtocol) {
        sendJsonError(
          res,
          403,
          `Static route for "${toolId}" is scoped to "${binding.allowedProtocol}", not "${clientProtocol}".`
        );
        return true;
      }

      const syntheticGrant = staticBindingToGrant(binding);
      await this.proxyRequestWithFailover(
        req,
        res,
        syntheticGrant,
        clientProtocol,
        `${subPath}${reqUrl.search}`,
        "static_proxy"
      );
      return true;
    }

    return false;
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");

    if (reqUrl.pathname === "/health") {
      const payload = JSON.stringify({
        status: "ok",
        activeGrants: this.tokens.activeCount,
        staticRoutes: this.staticRoutes.count,
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(payload);
      return;
    }

    const handled = await this.handleProxyRequest(req, res);
    if (!handled) {
      sendJsonError(res, 404, `Unknown gateway route: ${reqUrl.pathname}`);
    }
  }

  private buildCandidateTargets(grant: EphemeralRouteGrant): UpstreamRouteTarget[] {
    return [
      {
        subscriptionId: grant.subscriptionId,
        modelId: grant.modelId,
        upstreamProtocol: grant.upstreamProtocol,
        upstreamBaseUrl: grant.upstreamBaseUrl,
        secretRef: grant.secretRef,
      },
      ...grant.fallbackTargets,
    ];
  }

  private async proxyRequestWithFailover(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    grant: EphemeralRouteGrant,
    clientProtocol: WireProtocol,
    clientSuffix: string,
    usageKind: "agent_proxy" | "static_proxy" = "agent_proxy"
  ): Promise<void> {
    const rawBody = await readRequestBody(req);
    const contentType = Array.isArray(req.headers["content-type"])
      ? req.headers["content-type"][0]
      : req.headers["content-type"];
    const method = req.method ?? "POST";
    const targets = this.buildCandidateTargets(grant);

    let lastFailureStatus = 502;
    let lastFailureMessage = "All upstream targets failed.";

    for (let idx = 0; idx < targets.length; idx += 1) {
      const target = targets[idx]!;
      const hasMoreCandidates = idx < targets.length - 1;
      const startedAt = Date.now();

      let realKey: string;
      try {
        realKey = await this.deps.secretResolver.resolve(target.secretRef);
      } catch (err) {
        const msg = `Failed to resolve subscription credential: ${err instanceof Error ? err.message : String(err)}`;
        await this.recordProxyUsage(grant, target, startedAt, "error", 0, 0, 0, msg, usageKind);
        lastFailureStatus = 500;
        lastFailureMessage = msg;
        if (hasMoreCandidates) {
          grant.stats.failovers += 1;
          continue;
        }
        sendJsonError(res, 500, msg);
        return;
      }

      const needsTranslation = clientProtocol !== target.upstreamProtocol;
      let translator: ProtocolTranslator | undefined;
      let outgoingBody: Buffer;
      let upstreamSuffix = clientSuffix;

      if (needsTranslation) {
        translator = this.translators.get(clientProtocol, target.upstreamProtocol);
        if (!translator) {
          const msg = `No protocol translator registered for ${clientProtocol} -> ${target.upstreamProtocol}`;
          await this.recordProxyUsage(grant, target, startedAt, "error", 0, 0, 0, msg, usageKind);
          lastFailureStatus = 501;
          lastFailureMessage = msg;
          if (hasMoreCandidates) {
            grant.stats.failovers += 1;
            continue;
          }
          sendJsonError(res, 501, msg);
          return;
        }
        try {
          const translated = translator.translateRequest(rawBody, clientSuffix, target.modelId);
          outgoingBody = translated.body;
          upstreamSuffix = translated.upstreamSuffix;
        } catch (err) {
          const msg = `Protocol translation failed (${clientProtocol} -> ${target.upstreamProtocol}): ${
            err instanceof Error ? err.message : String(err)
          }`;
          await this.recordProxyUsage(grant, target, startedAt, "error", 0, 0, 0, msg, usageKind);
          sendJsonError(res, 400, msg);
          return;
        }
      } else {
        outgoingBody = lockModelInBody(rawBody, contentType, target.modelId);
      }

      const forwardHeaders = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (!value) continue;
        const lower = key.toLowerCase();
        if (HOP_BY_HOP_HEADERS.has(lower)) continue;
        if (lower === "authorization" || lower === "x-api-key") continue;
        if (needsTranslation && (lower === "anthropic-version" || lower === "anthropic-beta")) {
          continue;
        }
        if (Array.isArray(value)) {
          for (const v of value) forwardHeaders.append(key, v);
        } else {
          forwardHeaders.set(key, value);
        }
      }

      if (target.upstreamProtocol === "anthropic") {
        forwardHeaders.set("x-api-key", realKey);
        if (!forwardHeaders.has("anthropic-version")) {
          forwardHeaders.set("anthropic-version", "2023-06-01");
        }
      } else {
        forwardHeaders.set("authorization", `Bearer ${realKey}`);
      }
      if (needsTranslation) {
        forwardHeaders.set("content-type", "application/json");
      }

      const targetUrl = buildUpstreamUrl(
        target.upstreamBaseUrl,
        target.upstreamProtocol,
        upstreamSuffix
      );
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
        await this.recordProxyUsage(grant, target, startedAt, "error", 0, 0, 0, msg, usageKind);
        lastFailureStatus = 502;
        lastFailureMessage = `Upstream request failed: ${msg}`;
        if (hasMoreCandidates) {
          grant.stats.failovers += 1;
          continue;
        }
        sendJsonError(res, 502, lastFailureMessage);
        return;
      }

      if (hasMoreCandidates && RETRYABLE_UPSTREAM_STATUSES.has(upstreamRes.status)) {
        // Drain body so socket can be reused, log failed attempt, then failover
        await upstreamRes.arrayBuffer().catch(() => undefined);
        const msg = `Upstream HTTP ${upstreamRes.status} (triggering failover)`;
        await this.recordProxyUsage(grant, target, startedAt, "error", 0, 0, 0, msg, usageKind);
        grant.stats.failovers += 1;
        lastFailureStatus = upstreamRes.status;
        lastFailureMessage = msg;
        continue;
      }

      await this.streamOrTranslateResponse(res, upstreamRes, grant, target, translator, startedAt, usageKind);
      return;
    }

    sendJsonError(res, lastFailureStatus, lastFailureMessage);
  }

  private async streamOrTranslateResponse(
    res: http.ServerResponse,
    upstreamRes: Response,
    grant: EphemeralRouteGrant,
    target: UpstreamRouteTarget,
    translator: ProtocolTranslator | undefined,
    startedAt: number,
    usageKind: "agent_proxy" | "static_proxy" = "agent_proxy"
  ): Promise<void> {
    const respHeaders: Record<string, string> = {};
    upstreamRes.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower)) return;
      if (lower === "content-encoding") return;
      respHeaders[key] = value;
    });

    const respContentType = upstreamRes.headers.get("content-type") ?? "";
    const isSse = respContentType.toLowerCase().includes("text/event-stream");

    if (translator && upstreamRes.ok) {
      if (isSse) {
        respHeaders["content-type"] = "text/event-stream; charset=utf-8";
        res.writeHead(upstreamRes.status, respHeaders);

        const streamState = translator.createStreamTranslator(target.modelId);
        const decoder = new TextDecoder();
        if (upstreamRes.body) {
          const reader = upstreamRes.body.getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              const text = decoder.decode(value, { stream: true });
              for (const outChunk of streamState.processChunk(text)) {
                res.write(outChunk);
              }
            }
            const tail = decoder.decode();
            if (tail) {
              for (const outChunk of streamState.processChunk(tail)) {
                res.write(outChunk);
              }
            }
          } finally {
            reader.releaseLock();
          }
        }
        const finalResult = streamState.finalize();
        for (const outChunk of finalResult.chunks) {
          res.write(outChunk);
        }
        res.end();

        await this.recordProxyUsage(
          grant,
          target,
          startedAt,
          "ok",
          finalResult.usage.inputTokens,
          finalResult.usage.outputTokens,
          finalResult.usage.totalTokens,
          undefined,
          usageKind
        );
        return;
      }

      // Non-streaming JSON translation
      const rawBuf = Buffer.from(await upstreamRes.arrayBuffer());
      try {
        const translated = translator.translateJsonResponse(rawBuf, target.modelId);
        respHeaders["content-type"] = "application/json; charset=utf-8";
        respHeaders["content-length"] = String(translated.body.length);
        res.writeHead(upstreamRes.status, respHeaders);
        res.end(translated.body);

        await this.recordProxyUsage(
          grant,
          target,
          startedAt,
          "ok",
          translated.usage.inputTokens,
          translated.usage.outputTokens,
          translated.usage.totalTokens,
          undefined,
          usageKind
        );
        return;
      } catch (err) {
        const msg = `Failed to translate upstream JSON response: ${
          err instanceof Error ? err.message : String(err)
        }`;
        await this.recordProxyUsage(grant, target, startedAt, "error", 0, 0, 0, msg, usageKind);
        sendJsonError(res, 502, msg);
        return;
      }
    }

    // Transparent zero-overhead passthrough (also used for upstream error bodies)
    res.writeHead(upstreamRes.status, respHeaders);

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
      target,
      startedAt,
      status,
      parsedUsage.inputTokens,
      parsedUsage.outputTokens,
      parsedUsage.totalTokens,
      upstreamRes.ok ? undefined : `Upstream HTTP ${upstreamRes.status}`,
      usageKind
    );
  }

  private async recordProxyUsage(
    grant: EphemeralRouteGrant,
    target: UpstreamRouteTarget,
    startedAt: number,
    status: "ok" | "error",
    inputTokens: number,
    outputTokens: number,
    totalTokens: number,
    errorMessage?: string,
    usageKind: "agent_proxy" | "static_proxy" = "agent_proxy"
  ): Promise<void> {
    grant.stats.requests += 1;
    grant.stats.inputTokens += inputTokens;
    grant.stats.outputTokens += outputTokens;
    grant.stats.totalTokens += totalTokens;
    if (status === "ok") {
      grant.stats.lastSubscriptionId = target.subscriptionId;
      grant.stats.lastModelId = target.modelId;
    }

    const protocolLabel =
      grant.allowedProtocol === target.upstreamProtocol
        ? target.upstreamProtocol
        : `${grant.allowedProtocol}->${target.upstreamProtocol}`;

    try {
      await this.deps.ledger.append({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        runId: grant.runId,
        kind: usageKind,
        subscriptionId: target.subscriptionId,
        modelId: target.modelId,
        toolId: grant.toolId,
        protocol: protocolLabel,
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

function staticBindingToGrant(binding: StaticRouteBinding): EphemeralRouteGrant {
  return {
    token: binding.token,
    runId: `static_${binding.toolId}_${crypto.randomBytes(4).toString("hex")}`,
    subscriptionId: binding.subscriptionId,
    modelId: binding.modelId,
    toolId: binding.toolId,
    allowedProtocol: binding.allowedProtocol,
    upstreamProtocol: binding.upstreamProtocol,
    upstreamBaseUrl: binding.upstreamBaseUrl,
    secretRef: binding.secretRef,
    fallbackTargets: binding.fallbackTargets,
    expiresAt: Number.MAX_SAFE_INTEGER,
    stats: {
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      failovers: 0,
    },
  };
}
