import crypto from "node:crypto";
import type { WireProtocol } from "@loa-ai/core";

export interface GrantStats {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface EphemeralRouteGrant {
  token: string;
  runId: string;
  subscriptionId: string;
  modelId: string;
  toolId: string;
  allowedProtocol: WireProtocol;
  upstreamBaseUrl: string;
  secretRef: string;
  expiresAt: number;
  stats: GrantStats;
}

export interface MintGrantInput {
  runId: string;
  subscriptionId: string;
  modelId: string;
  toolId: string;
  allowedProtocol: WireProtocol;
  upstreamBaseUrl: string;
  secretRef: string;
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
      upstreamBaseUrl: input.upstreamBaseUrl.replace(/\/+$/, ""),
      secretRef: input.secretRef,
      expiresAt: Date.now() + input.ttlMs,
      stats: {
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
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
