import { z } from "zod";

export const CapabilitySchema = z.enum([
  "text",
  "coding",
  "image_gen",
  "video_gen",
  "web_search",
]);
export type Capability = z.infer<typeof CapabilitySchema>;

export const WireProtocolSchema = z.enum(["openai", "anthropic"]);
export type WireProtocol = z.infer<typeof WireProtocolSchema>;

export const ModelProtocolSchema = z.enum(["openai", "anthropic", "volc_image", "web_search"]);
export type ModelProtocol = z.infer<typeof ModelProtocolSchema>;

export const PermissionModeSchema = z.enum([
  "read_only",
  "workspace_write",
  "full_auto",
]);
export type PermissionMode = z.infer<typeof PermissionModeSchema>;

export const ModelConfigSchema = z.object({
  id: z.string().min(1),
  alias: z.string().min(1).optional(),
  capabilities: z.array(CapabilitySchema).min(1),
  preferred_protocol: ModelProtocolSchema.default("openai"),
  context_window: z.number().int().positive().optional(),
  defaults: z
    .object({
      size: z.string().optional(),
      max_tokens: z.number().int().positive().optional(),
      temperature: z.number().min(0).max(2).optional(),
    })
    .optional(),
});
export type ModelConfig = z.infer<typeof ModelConfigSchema>;

export const QuotaConfigSchema = z.object({
  source: z
    .enum(["local_ledger", "minimax_token_plan_api", "volc_arkcli"])
    .default("local_ledger"),
  endpoint: z.string().url().optional(),
  product: z.string().min(1).optional(),
  binary: z.string().min(1).optional(),
  reset_cycle: z.string().default("monthly"),
});
export type QuotaConfig = z.infer<typeof QuotaConfigSchema>;

export const SubscriptionConfigSchema = z.object({
  display_name: z.string().min(1),
  provider_type: z.enum(["minimax", "volcengine_ark", "openai_compatible", "anthropic_compatible"]),
  enabled: z.boolean().default(true),
  auth: z.object({
    secret_ref: z.string().min(1),
  }),
  endpoints: z
    .object({
      openai: z.string().url().optional(),
      anthropic: z.string().url().optional(),
      image_gen: z.string().url().optional(),
      web_search: z.string().url().optional(),
    })
    .refine(
      (e) => Boolean(e.openai || e.anthropic || e.image_gen || e.web_search),
      "Subscription must define at least one endpoint (openai, anthropic, image_gen, or web_search)"
    ),
  quota: QuotaConfigSchema.default({ source: "local_ledger", reset_cycle: "monthly" }),
  models: z.array(ModelConfigSchema).min(1),
});
export type SubscriptionConfig = z.infer<typeof SubscriptionConfigSchema>;

export const ToolConfigSchema = z.object({
  enabled: z.boolean().default(true),
  binary: z.string().min(1).default("auto"),
  preferred_protocol: WireProtocolSchema.default("openai"),
  default_permission: PermissionModeSchema.default("workspace_write"),
});
export type ToolConfig = z.infer<typeof ToolConfigSchema>;

export const DefaultsConfigSchema = z.object({
  artifact_dir: z.string().default("~/.loa/artifacts"),
  run_log_dir: z.string().default("~/.loa/runs"),
  agent_timeout_sec: z.number().int().min(10).max(3600).default(300),
  max_output_chars: z.number().int().min(500).max(200000).default(16000),
  allowed_cwd_roots: z.array(z.string()).default(["~/Desktop", "~/Projects", "/tmp"]),
});
export type DefaultsConfig = z.infer<typeof DefaultsConfigSchema>;

export const PrimaryToolTargetSchema = z.enum([
  "antigravity",
  "claude-code",
  "claude-desktop",
  "cursor",
]);
export type PrimaryToolTarget = z.infer<typeof PrimaryToolTargetSchema>;

export const PrimaryToolTransportSchema = z.enum(["stdio", "http"]);
export type PrimaryToolTransport = z.infer<typeof PrimaryToolTransportSchema>;

export const PrimaryToolConfigSchema = z.object({
  name: PrimaryToolTargetSchema.default("antigravity"),
  transport: PrimaryToolTransportSchema.default("stdio"),
  mcp_config_path: z.string().default("~/.gemini/config/mcp_config.json"),
  skill_path: z.string().default("~/.gemini/config/skills/loa-assets/SKILL.md"),
});
export type PrimaryToolConfig = z.infer<typeof PrimaryToolConfigSchema>;

export const DaemonConfigSchema = z.object({
  host: z.string().default("127.0.0.1"),
  port: z.number().int().min(1024).max(65535).default(4318),
  static_routes_enabled: z.boolean().default(true),
});
export type DaemonConfig = z.infer<typeof DaemonConfigSchema>;

export const LoaConfigSchema = z.object({
  version: z.literal(1).default(1),
  defaults: DefaultsConfigSchema.default({}),
  daemon: DaemonConfigSchema.default({}),
  subscriptions: z.record(z.string().min(1), SubscriptionConfigSchema).default({}),
  tools: z.record(z.string().min(1), ToolConfigSchema).default({
    claude: {
      enabled: true,
      binary: "auto",
      preferred_protocol: "anthropic",
      default_permission: "workspace_write",
    },
    codex: {
      enabled: true,
      binary: "auto",
      preferred_protocol: "openai",
      default_permission: "workspace_write",
    },
    opencode: {
      enabled: true,
      binary: "auto",
      preferred_protocol: "openai",
      default_permission: "workspace_write",
    },
    gemini: {
      enabled: true,
      binary: "auto",
      preferred_protocol: "openai",
      default_permission: "workspace_write",
    },
    kimi: {
      enabled: true,
      binary: "auto",
      preferred_protocol: "openai",
      default_permission: "workspace_write",
    },
  }),
  primary_tool: PrimaryToolConfigSchema.default({}),
});
export type LoaConfig = z.infer<typeof LoaConfigSchema>;

export function resolveModel(
  subscription: SubscriptionConfig,
  modelOrAlias: string
): ModelConfig | undefined {
  return subscription.models.find(
    (m) => m.id === modelOrAlias || (m.alias !== undefined && m.alias === modelOrAlias)
  );
}

export function negotiateWireProtocol(
  subscription: SubscriptionConfig,
  model: ModelConfig,
  toolSupported: readonly WireProtocol[],
  toolPreferred?: WireProtocol
): WireProtocol | null {
  const subSupported: WireProtocol[] = [];
  if (subscription.endpoints.openai) subSupported.push("openai");
  if (subscription.endpoints.anthropic) subSupported.push("anthropic");

  const common = subSupported.filter((p) => toolSupported.includes(p));
  if (common.length === 0) {
    return null;
  }

  if (
    (model.preferred_protocol === "openai" || model.preferred_protocol === "anthropic") &&
    common.includes(model.preferred_protocol)
  ) {
    return model.preferred_protocol;
  }

  if (toolPreferred && common.includes(toolPreferred)) {
    return toolPreferred;
  }

  return common[0] ?? null;
}

export interface WireProtocolPlan {
  clientProtocol: WireProtocol;
  upstreamProtocol: WireProtocol;
  translated: boolean;
}

export function resolveProtocolPlan(
  subscription: SubscriptionConfig,
  model: ModelConfig,
  toolSupported: readonly WireProtocol[],
  toolPreferred?: WireProtocol
): WireProtocolPlan | null {
  const direct = negotiateWireProtocol(subscription, model, toolSupported, toolPreferred);
  if (direct) {
    return {
      clientProtocol: direct,
      upstreamProtocol: direct,
      translated: false,
    };
  }

  const subSupported: WireProtocol[] = [];
  if (subscription.endpoints.openai) subSupported.push("openai");
  if (subscription.endpoints.anthropic) subSupported.push("anthropic");

  if (subSupported.length === 0 || toolSupported.length === 0) {
    return null;
  }

  const clientProtocol =
    toolPreferred && toolSupported.includes(toolPreferred) ? toolPreferred : toolSupported[0]!;

  const upstreamProtocol =
    (model.preferred_protocol === "openai" || model.preferred_protocol === "anthropic") &&
    subSupported.includes(model.preferred_protocol)
      ? model.preferred_protocol
      : subSupported[0]!;

  return {
    clientProtocol,
    upstreamProtocol,
    translated: clientProtocol !== upstreamProtocol,
  };
}
