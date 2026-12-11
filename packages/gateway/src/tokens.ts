import crypto from "node:crypto";
import type { WireProtocol } from "@loa-ai/core";

export interface GrantStats {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  failovers: number;
  lastSubscriptionId?: string;
  lastModelId?: string;
}

export interface UpstreamRouteTarget {
  subscriptionId: string;
  modelId: string;
  upstreamProtocol: WireProtocol;
  upstreamBaseUrl: string;
  secretRef: string;
}

export interface EphemeralRouteGrant {
  token: string;
  runId: string;
  subscriptionId: string;
  modelId: string;
  toolId: string;
  allowedProtocol: WireProtocol;
  upstreamProtocol: WireProtocol;
  upstreamBaseUrl: string;
  secretRef: string;
  fallbackTargets: UpstreamRouteTarget[];
  expiresAt: number;
  stats: GrantStats;
}

export interface MintGrantInput {
  runId: string;
  subscriptionId: string;
  modelId: string;
  toolId: string;
  allowedProtocol: WireProtocol;
  upstreamProtocol?: WireProtocol;
  upstreamBaseUrl: string;
  secretRef: string;
  fallbackTargets?: UpstreamRouteTarget[];
  ttlMs: number;
}

export class EphemeralTokenRegistry {
  private readonly grants = new Map<string, EphemeralRouteGrant>();

  mint(input: MintGrantInput): EphemeralRouteGrant {
    const token = `loa_ep_${crypto.randomBytes(32).toString("hex")}`;
    const grant: EphemeralRouteGrant = {
      token,
      runId: input.runId,
      subscriptionId: input.subscriptionId,
      modelId: input.modelId,
      toolId: input.toolId,
      allowedProtocol: input.allowedProtocol,
      upstreamProtocol: input.upstreamProtocol ?? input.allowedProtocol,
      upstreamBaseUrl: input.upstreamBaseUrl.replace(/\/+$/, ""),
      secretRef: input.secretRef,
      fallbackTargets: (input.fallbackTargets ?? []).map((t) => ({
        ...t,
        upstreamBaseUrl: t.upstreamBaseUrl.replace(/\/+$/, ""),
      })),
      expiresAt: Date.now() + input.ttlMs,
      stats: {
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        failovers: 0,
      },
    };
    this.grants.set(token, grant);
    return grant;
  }

  lookup(token: string): EphemeralRouteGrant | undefined {
    const grant = this.grants.get(token);
    if (!grant) {
      return undefined;
    }
    if (Date.now() > grant.expiresAt) {
      this.grants.delete(token);
      return undefined;
    }
    return grant;
  }

  revoke(token: string): EphemeralRouteGrant | undefined {
    const grant = this.grants.get(token);
    this.grants.delete(token);
    return grant;
  }

  revokeAll(): void {
    this.grants.clear();
  }

  get activeCount(): number {
    return this.grants.size;
  }
}

export interface StaticRouteBinding {
  toolId: string;
  token: string;
  subscriptionId: string;
  modelId: string;
  allowedProtocol: WireProtocol;
  upstreamProtocol: WireProtocol;
  upstreamBaseUrl: string;
  secretRef: string;
  fallbackTargets: UpstreamRouteTarget[];
}

export class StaticRouteRegistry {
  private readonly bindings = new Map<string, StaticRouteBinding>();

  set(binding: StaticRouteBinding): void {
    this.bindings.set(binding.toolId, {
      ...binding,
      upstreamBaseUrl: binding.upstreamBaseUrl.replace(/\/+$/, ""),
      fallbackTargets: binding.fallbackTargets.map((t) => ({
        ...t,
        upstreamBaseUrl: t.upstreamBaseUrl.replace(/\/+$/, ""),
      })),
    });
  }

  delete(toolId: string): boolean {
    return this.bindings.delete(toolId);
  }

  clear(): void {
    this.bindings.clear();
  }

  lookup(toolId: string, token: string): StaticRouteBinding | undefined {
    const binding = this.bindings.get(toolId);
    if (!binding) return undefined;
    // Constant-time comparison for static route token
    const a = Buffer.from(binding.token, "utf8");
    const b = Buffer.from(token, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return undefined;
    }
    return binding;
  }

  list(): StaticRouteBinding[] {
    return Array.from(this.bindings.values());
  }

  get count(): number {
    return this.bindings.size;
  }
}
