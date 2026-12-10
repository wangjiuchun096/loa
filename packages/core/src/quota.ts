import fs from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expandHome } from "./paths.js";
import type { LoaConfig, SubscriptionConfig } from "./schema.js";
import type { SecretResolver } from "./credentials.js";
import type { SubscriptionLocalUsage, UsageLedger } from "./ledger.js";

const execFileAsync = promisify(execFile);

export interface QuotaSummary {
  subscriptionId: string;
  displayName: string;
  enabled: boolean;
  accuracy: "api_exact" | "local_estimated";
  resetCycle: string;
  localUsage: SubscriptionLocalUsage;
  remoteQuota?: Record<string, unknown>;
  remoteError?: string;
}

interface CacheEntry {
  expiresAt: number;
  data: Record<string, unknown>;
}

const remoteQuotaCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 30_000;

async function isExecutable(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    await fs.access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveArkCliBinary(configuredBinary?: string): Promise<string | undefined> {
  if (configuredBinary && configuredBinary !== "auto") {
    const resolved = path.resolve(expandHome(configuredBinary));
    return (await isExecutable(resolved)) ? resolved : undefined;
  }

  const pathDirs = (process.env["PATH"] ?? "").split(path.delimiter).filter(Boolean);
  const candidates = [
    path.join(path.dirname(process.execPath), "arkcli"),
    ...pathDirs.map((d) => path.join(d, "arkcli")),
    expandHome("~/.local/bin/arkcli"),
    "/opt/homebrew/bin/arkcli",
    "/usr/local/bin/arkcli",
  ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const normalized = path.resolve(candidate);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    if (await isExecutable(normalized)) {
      return normalized;
    }
  }
  return undefined;
}

async function fetchMiniMaxQuota(
  endpoint: string,
  apiKey: string
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const json = (await res.json()) as Record<string, unknown>;
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchVolcArkCliQuota(
  product: string,
  configuredBinary?: string
): Promise<Record<string, unknown>> {
  const binPath = await resolveArkCliBinary(configuredBinary);
  if (!binPath) {
    throw new Error(
      "arkcli binary not found. Install `@volcengine/ark-cli` and run `arkcli auth login volc-sso`."
    );
  }

  const { stdout } = await execFileAsync(
    binPath,
    ["usage", "plan", "--product", product, "--format", "json"],
    { timeout: 10_000 }
  );

  const parsed = JSON.parse(stdout) as Record<string, unknown>;
  if (parsed["ok"] === false) {
    const errObj = parsed["error"] as Record<string, unknown> | undefined;
    throw new Error(String(errObj?.["message"] ?? "arkcli returned ok=false"));
  }

  const rawItems = Array.isArray(parsed["items"])
    ? (parsed["items"] as Array<Record<string, unknown>>)
    : [];

  const normalizedItems = rawItems.map((item) => {
    const rawPeriods = Array.isArray(item["periods"])
      ? (item["periods"] as Array<Record<string, unknown>>)
      : [];
    const periods = rawPeriods.map((p) => {
      const total = typeof p["total"] === "number" ? p["total"] : undefined;
      const used = typeof p["used"] === "number" ? p["used"] : 0;
      const remaining = total !== undefined ? Math.max(0, Number((total - used).toFixed(4))) : undefined;
      return {
        label: p["label"],
        used,
        total,
        remaining,
        percent: p["percent"],
        ...(p["reset_at"] ? { reset_at: p["reset_at"] } : {}),
      };
    });
    return {
      product: item["product"],
      edition: item["edition"],
      tier: item["tier"],
      subscribed: item["subscribed"],
      periods,
    };
  });

  const viewer = parsed["viewer"] as Record<string, unknown> | undefined;
  return {
    source: "arkcli",
    profile: viewer?.["profile"],
    region: viewer?.["region"],
    items: normalizedItems,
  };
}

function emptyUsage(subscriptionId: string): SubscriptionLocalUsage {
  return {
    subscriptionId,
    requests: 0,
    succeeded: 0,
    failed: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    generatedImages: 0,
  };
}

export async function getQuotaSummaries(
  config: LoaConfig,
  secretResolver: SecretResolver,
  ledger: UsageLedger,
  options?: { subscription?: string; refresh?: boolean }
): Promise<QuotaSummary[]> {
  const localMap = await ledger.summarize(options?.subscription);
  const results: QuotaSummary[] = [];

  for (const [subId, sub] of Object.entries(config.subscriptions)) {
    if (options?.subscription && subId !== options.subscription) {
      continue;
    }
    const summary = await buildSingleQuotaSummary(
      subId,
      sub,
      secretResolver,
      localMap[subId] ?? emptyUsage(subId),
      Boolean(options?.refresh)
    );
    results.push(summary);
  }

  return results;
}

async function buildSingleQuotaSummary(
  subId: string,
  sub: SubscriptionConfig,
  secretResolver: SecretResolver,
  localUsage: SubscriptionLocalUsage,
  refresh: boolean
): Promise<QuotaSummary> {
  const base: QuotaSummary = {
    subscriptionId: subId,
    displayName: sub.display_name,
    enabled: sub.enabled,
    accuracy: "local_estimated",
    resetCycle: sub.quota.reset_cycle,
    localUsage,
  };

  if (!sub.enabled || sub.quota.source === "local_ledger") {
    return base;
  }

  if (sub.quota.source === "minimax_token_plan_api") {
    const endpoint =
      sub.quota.endpoint ?? "https://api.minimaxi.com/v1/api/openplatform/coding_plan/remains";
    const cacheKey = `${subId}:${endpoint}`;
    const now = Date.now();
    const cached = remoteQuotaCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > now) {
      return {
        ...base,
        accuracy: "api_exact",
        remoteQuota: cached.data,
      };
    }

    try {
      const apiKey = await secretResolver.resolve(sub.auth.secret_ref);
      const data = await fetchMiniMaxQuota(endpoint, apiKey);
      remoteQuotaCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, data });
      return {
        ...base,
        accuracy: "api_exact",
        remoteQuota: data,
      };
    } catch (err) {
      return {
        ...base,
        accuracy: "local_estimated",
        remoteError: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (sub.quota.source === "volc_arkcli") {
    const product = sub.quota.product ?? "agent-plan";
    const cacheKey = `${subId}:arkcli:${product}`;
    const now = Date.now();
    const cached = remoteQuotaCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > now) {
      return {
        ...base,
        accuracy: "api_exact",
        remoteQuota: cached.data,
      };
    }

    try {
      const data = await fetchVolcArkCliQuota(product, sub.quota.binary);
      remoteQuotaCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, data });
      return {
        ...base,
        accuracy: "api_exact",
        remoteQuota: data,
      };
    } catch (err) {
      return {
        ...base,
        accuracy: "local_estimated",
        remoteError: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return base;
}
