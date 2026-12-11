import {
  resolveModel,
  resolveProtocolPlan,
  type Capability,
  type LoaConfig,
  type ModelConfig,
  type SubscriptionConfig,
  type WireProtocol,
  type WireProtocolPlan,
} from "./schema.js";
import type { SecretResolver } from "./credentials.js";
import type { UsageLedger } from "./ledger.js";
import { getQuotaSummaries, type QuotaSummary } from "./quota.js";

export interface QuotaWindowSignal {
  label: string;
  remainingRatio: number;
  hoursUntilReset?: number;
}

export interface NormalizedQuotaHealth {
  accuracy: "api_exact" | "local_estimated";
  effectiveRemainingRatio: number;
  exhausted: boolean;
  soonestResetHours?: number;
  soonestWindowRemainingRatio?: number;
  windows: QuotaWindowSignal[];
}

export interface RouteCandidate {
  subscriptionId: string;
  displayName: string;
  modelId: string;
  alias?: string;
  score: number;
  quotaHealth: NormalizedQuotaHealth;
  protocolPlan?: WireProtocolPlan;
  reasons: string[];
}

export interface AutoRouteRequest {
  capability: Capability;
  subscription?: string;
  model?: string;
  toolSupportedProtocols?: readonly WireProtocol[];
  toolPreferredProtocol?: WireProtocol;
  refreshQuota?: boolean;
  nowMs?: number;
}

export interface AutoRouteDecision {
  autoSelected: boolean;
  selected: RouteCandidate;
  fallbacks: RouteCandidate[];
  candidates: RouteCandidate[];
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function parseMiniMaxQuota(
  remoteQuota: Record<string, unknown>,
  capability: Capability,
  nowMs: number
): QuotaWindowSignal[] | null {
  const remains = remoteQuota["model_remains"];
  if (!Array.isArray(remains) || remains.length === 0) {
    return null;
  }

  const entries = remains.filter(
    (item): item is Record<string, unknown> => Boolean(item && typeof item === "object")
  );
  if (entries.length === 0) return null;

  const preferredName = capability === "video_gen" ? "video" : "general";
  const selected =
    entries.find((e) => String(e["model_name"] ?? "").toLowerCase() === preferredName) ??
    entries[0]!;

  const windows: QuotaWindowSignal[] = [];

  // 5h rolling interval
  let intervalRemaining: number | undefined;
  if (typeof selected["current_interval_remaining_percent"] === "number") {
    intervalRemaining = clamp01(selected["current_interval_remaining_percent"] / 100);
  } else if (
    typeof selected["current_interval_total_count"] === "number" &&
    selected["current_interval_total_count"] > 0 &&
    typeof selected["current_interval_usage_count"] === "number"
  ) {
    intervalRemaining = clamp01(
      selected["current_interval_usage_count"] / selected["current_interval_total_count"]
    );
  }

  if (intervalRemaining !== undefined) {
    let hoursUntilReset: number | undefined;
    if (typeof selected["remains_time"] === "number" && selected["remains_time"] > 0) {
      hoursUntilReset = selected["remains_time"] / 3_600_000;
    } else if (typeof selected["end_time"] === "number" && selected["end_time"] > nowMs) {
      hoursUntilReset = (selected["end_time"] - nowMs) / 3_600_000;
    }
    windows.push({
      label: "5h",
      remainingRatio: intervalRemaining,
      hoursUntilReset,
    });
  }

  // Weekly window
  let weeklyRemaining: number | undefined;
  if (typeof selected["current_weekly_remaining_percent"] === "number") {
    weeklyRemaining = clamp01(selected["current_weekly_remaining_percent"] / 100);
  } else if (
    typeof selected["current_weekly_total_count"] === "number" &&
    selected["current_weekly_total_count"] > 0 &&
    typeof selected["current_weekly_usage_count"] === "number"
  ) {
    weeklyRemaining = clamp01(
      selected["current_weekly_usage_count"] / selected["current_weekly_total_count"]
    );
  }

  if (weeklyRemaining !== undefined) {
    let hoursUntilReset: number | undefined;
    if (
      typeof selected["weekly_remains_time"] === "number" &&
      selected["weekly_remains_time"] > 0
    ) {
      hoursUntilReset = selected["weekly_remains_time"] / 3_600_000;
    } else if (
      typeof selected["weekly_end_time"] === "number" &&
      selected["weekly_end_time"] > nowMs
    ) {
      hoursUntilReset = (selected["weekly_end_time"] - nowMs) / 3_600_000;
    }
    windows.push({
      label: "weekly",
      remainingRatio: weeklyRemaining,
      hoursUntilReset,
    });
  }

  return windows.length > 0 ? windows : null;
}

function parseVolcArkCliQuota(
  remoteQuota: Record<string, unknown>,
  nowMs: number
): QuotaWindowSignal[] | null {
  if (remoteQuota["source"] !== "arkcli" || !Array.isArray(remoteQuota["items"])) {
    return null;
  }

  const items = remoteQuota["items"].filter(
    (item): item is Record<string, unknown> => Boolean(item && typeof item === "object")
  );
  const activeItem = items.find((i) => i["subscribed"] === true) ?? items[0];
  if (!activeItem || !Array.isArray(activeItem["periods"])) {
    return null;
  }

  const windows: QuotaWindowSignal[] = [];
  for (const rawPeriod of activeItem["periods"]) {
    if (!rawPeriod || typeof rawPeriod !== "object") continue;
    const p = rawPeriod as Record<string, unknown>;
    const label = String(p["label"] ?? "window");

    let remainingRatio: number | undefined;
    if (
      typeof p["total"] === "number" &&
      p["total"] > 0 &&
      typeof p["remaining"] === "number"
    ) {
      remainingRatio = clamp01(p["remaining"] / p["total"]);
    } else if (typeof p["percent"] === "number") {
      // arkcli `percent` is percentage used (0..100)
      remainingRatio = clamp01(1 - p["percent"] / 100);
    }

    if (remainingRatio === undefined) continue;

    let hoursUntilReset: number | undefined;
    if (typeof p["reset_at"] === "string") {
      const resetTs = Date.parse(p["reset_at"]);
      if (Number.isFinite(resetTs) && resetTs > nowMs) {
        hoursUntilReset = (resetTs - nowMs) / 3_600_000;
      }
    }

    windows.push({
      label,
      remainingRatio,
      hoursUntilReset,
    });
  }

  return windows.length > 0 ? windows : null;
}

export function normalizeQuotaHealth(
  summary: QuotaSummary | undefined,
  capability: Capability,
  nowMs: number = Date.now()
): NormalizedQuotaHealth {
  if (!summary || summary.accuracy !== "api_exact" || !summary.remoteQuota) {
    return {
      accuracy: "local_estimated",
      effectiveRemainingRatio: 0.5,
      exhausted: false,
      windows: [],
    };
  }

  const windows =
    parseMiniMaxQuota(summary.remoteQuota, capability, nowMs) ??
    parseVolcArkCliQuota(summary.remoteQuota, nowMs) ??
    [];

  if (windows.length === 0) {
    return {
      accuracy: "local_estimated",
      effectiveRemainingRatio: 0.5,
      exhausted: false,
      windows: [],
    };
  }

  const effectiveRemainingRatio = Math.min(...windows.map((w) => w.remainingRatio));
  const windowsWithReset = windows
    .filter((w) => w.hoursUntilReset !== undefined && w.remainingRatio >= 0.25)
    .sort((a, b) => (a.hoursUntilReset ?? Infinity) - (b.hoursUntilReset ?? Infinity));

  const soonest = windowsWithReset[0];

  return {
    accuracy: "api_exact",
    effectiveRemainingRatio,
    exhausted: effectiveRemainingRatio <= 0.02,
    soonestResetHours: soonest?.hoursUntilReset,
    soonestWindowRemainingRatio: soonest?.remainingRatio,
    windows,
  };
}

function computeUrgencyBonus(health: NormalizedQuotaHealth): { bonus: number; note?: string } {
  const hours = health.soonestResetHours;
  const ratio = health.soonestWindowRemainingRatio;
  if (hours === undefined || ratio === undefined || ratio < 0.25) {
    return { bonus: 0 };
  }

  if (hours <= 2) {
    return { bonus: 20 * ratio, note: `resets in ${round1(hours)}h (high urgency)` };
  }
  if (hours <= 6) {
    return { bonus: 14 * ratio, note: `resets in ${round1(hours)}h (active short window)` };
  }
  if (hours <= 24) {
    return { bonus: 9 * ratio, note: `resets in ${round1(hours)}h` };
  }
  if (hours <= 72) {
    return { bonus: 5 * ratio, note: `resets in ${round1(hours)}h` };
  }
  if (hours <= 168) {
    return { bonus: 2 * ratio, note: `resets in ${round1(hours / 24)}d` };
  }
  return { bonus: 0 };
}

function isModelEligibleForCapability(
  sub: SubscriptionConfig,
  model: ModelConfig,
  capability: Capability
): boolean {
  if (!model.capabilities.includes(capability)) {
    return false;
  }
  if (capability === "image_gen") {
    return Boolean(sub.endpoints.image_gen || sub.endpoints.openai);
  }
  if (capability === "web_search") {
    return Boolean(sub.endpoints.web_search || sub.endpoints.openai);
  }
  return Boolean(sub.endpoints.openai || sub.endpoints.anthropic);
}

export function isAutoSelector(value: string | undefined): boolean {
  return value === undefined || value.trim().length === 0 || value.trim().toLowerCase() === "auto";
}

export async function selectOptimalRoute(
  config: LoaConfig,
  secretResolver: SecretResolver,
  ledger: UsageLedger,
  request: AutoRouteRequest
): Promise<AutoRouteDecision> {
  const autoSub = isAutoSelector(request.subscription);
  const autoModel = isAutoSelector(request.model);
  const nowMs = request.nowMs ?? Date.now();

  const quotaSummaries = await getQuotaSummaries(config, secretResolver, ledger, {
    subscription: autoSub ? undefined : request.subscription,
    refresh: Boolean(request.refreshQuota),
  });
  const quotaBySub = new Map<string, QuotaSummary>(
    quotaSummaries.map((q) => [q.subscriptionId, q])
  );

  const candidates: RouteCandidate[] = [];

  for (const [subId, sub] of Object.entries(config.subscriptions)) {
    if (!autoSub && subId !== request.subscription) {
      continue;
    }
    if (!sub.enabled) {
      continue;
    }

    const secretStatus = await secretResolver.check(sub.auth.secret_ref);
    if (!secretStatus.available) {
      continue;
    }

    const quotaSummary = quotaBySub.get(subId);
    const health = normalizeQuotaHealth(quotaSummary, request.capability, nowMs);

    const modelsToConsider = autoModel
      ? sub.models.filter((m) => isModelEligibleForCapability(sub, m, request.capability))
      : (() => {
          const found = resolveModel(sub, request.model!);
          return found && isModelEligibleForCapability(sub, found, request.capability)
            ? [found]
            : [];
        })();

    for (const model of modelsToConsider) {
      let protocolPlan: WireProtocolPlan | undefined;
      if (request.toolSupportedProtocols && request.toolSupportedProtocols.length > 0) {
        const plan = resolveProtocolPlan(
          sub,
          model,
          request.toolSupportedProtocols,
          request.toolPreferredProtocol
        );
        if (!plan) continue;
        protocolPlan = plan;
      }

      const reasons: string[] = [];
      let score = 0;

      // 1. Quota remaining ratio (0..55 pts)
      const quotaPts = health.effectiveRemainingRatio * 55;
      score += quotaPts;
      if (health.accuracy === "api_exact") {
        reasons.push(
          `quota ${Math.round(health.effectiveRemainingRatio * 100)}% min remaining (api_exact)`
        );
      } else {
        reasons.push("quota local_estimated (neutral 50%)");
      }

      if (health.exhausted) {
        score -= 50;
        reasons.push("exhausted quota penalty");
      }

      // 2. Reset cycle urgency (0..20 pts)
      const urgency = computeUrgencyBonus(health);
      if (urgency.bonus > 0) {
        score += urgency.bonus;
        if (urgency.note) reasons.push(urgency.note);
      }

      // 3. Protocol & capability fit (0..15 pts)
      if (protocolPlan) {
        if (!protocolPlan.translated) {
          score += 10;
          reasons.push(`direct ${protocolPlan.clientProtocol} protocol`);
        } else {
          score += 4;
          reasons.push(
            `gateway-translated ${protocolPlan.clientProtocol}->${protocolPlan.upstreamProtocol}`
          );
        }
      } else {
        score += 8;
      }

      const ctx = model.context_window ?? 0;
      if (ctx >= 250_000) {
        score += 5;
      } else if (ctx >= 180_000) {
        score += 3;
      } else {
        score += 1;
      }

      // 4. Reliability & accuracy signal (0..10 pts)
      let reliability = health.accuracy === "api_exact" ? 8 : 5;
      const localUsage = quotaSummary?.localUsage;
      if (localUsage && localUsage.requests >= 3) {
        const errorRate = localUsage.failed / localUsage.requests;
        if (errorRate > 0) {
          reliability -= errorRate * 10;
          reasons.push(`local error rate ${Math.round(errorRate * 100)}%`);
        }
      }
      score += reliability;

      candidates.push({
        subscriptionId: subId,
        displayName: sub.display_name,
        modelId: model.id,
        alias: model.alias,
        score: round1(Math.max(0, Math.min(100, score))),
        quotaHealth: health,
        protocolPlan,
        reasons,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return `${a.subscriptionId}/${a.modelId}`.localeCompare(`${b.subscriptionId}/${b.modelId}`);
  });

  if (candidates.length === 0) {
    const scope = autoSub ? "any enabled/ready subscription" : `subscription "${request.subscription}"`;
    const modelNote = autoModel ? "" : ` matching model "${request.model}"`;
    throw new Error(
      `No eligible route found for capability "${request.capability}" in ${scope}${modelNote}. Check credentials and config.yaml.`
    );
  }

  const [selected, ...fallbacks] = candidates;
  return {
    autoSelected: autoSub || autoModel,
    selected: selected!,
    fallbacks,
    candidates,
  };
}
