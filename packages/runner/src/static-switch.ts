import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  expandHome,
  getBackupsDir,
  getStaticProfilesStatePath,
  resolveModel,
  resolveProtocolPlan,
  type LoaConfig,
  type SecretResolver,
  type WireProtocol,
} from "@loa-ai/core";
import type { StaticRouteBinding, StaticRouteRegistry, UpstreamRouteTarget } from "@loa-ai/gateway";
import type { ToolRegistry } from "./registry.js";

export type StaticSwitchMode = "gateway" | "direct";

export interface StaticProfileCompanionFile {
  targetPath: string;
  backupPath?: string;
  existedBeforeSwitch: boolean;
}

export interface StaticProfileEntry {
  toolId: string;
  subscriptionId: string;
  modelId: string;
  mode: StaticSwitchMode;
  clientProtocol: WireProtocol;
  upstreamProtocol: WireProtocol;
  staticToken?: string;
  targetConfigPath: string;
  backupPath?: string;
  existedBeforeSwitch: boolean;
  extraFiles?: StaticProfileCompanionFile[];
  appliedAt: string;
}

export interface ToolConfigPreviewFile {
  path: string;
  exists: boolean;
  content: string;
}

export interface ToolConfigPreview {
  toolId: string;
  files: ToolConfigPreviewFile[];
}

export interface StaticProfilesState {
  version: 1;
  profiles: Record<string, StaticProfileEntry>;
}

export interface ApplyStaticProfileInput {
  toolId: string;
  subscriptionId: string;
  modelId: string;
  mode?: StaticSwitchMode;
  daemonBaseUrl?: string;
  /** Optional override for test isolation (default resolves tool's real global config path) */
  configTargetOverrides?: Partial<Record<string, string>>;
  stateFilePath?: string;
  backupsDir?: string;
}

export interface ApplyStaticProfileResult {
  entry: StaticProfileEntry;
  warning?: string;
}

export interface RestoreStaticProfileResult {
  toolId: string;
  targetConfigPath: string;
  restoredFromBackup?: string;
  removedCreatedFile: boolean;
}

export function getDefaultToolGlobalConfigPath(toolId: string): string {
  switch (toolId) {
    case "claude":
      return path.resolve(expandHome("~/.claude/settings.json"));
    case "codex": {
      const codexHome = process.env["CODEX_HOME"]
        ? expandHome(process.env["CODEX_HOME"])
        : expandHome("~/.codex");
      return path.resolve(codexHome, "config.toml");
    }
    case "opencode":
      return path.resolve(expandHome("~/.config/opencode/opencode.json"));
    case "gemini":
      return path.resolve(expandHome("~/.gemini/.env"));
    case "kimi": {
      const kimiHome = process.env["KIMI_CODE_HOME"]
        ? expandHome(process.env["KIMI_CODE_HOME"])
        : expandHome("~/.kimi-code");
      return path.resolve(kimiHome, "config.toml");
    }
    default:
      throw new Error(
        `Static profile switching is not supported for tool "${toolId}". Supported: claude, codex, opencode, gemini, kimi.`
      );
  }
}

export function getCompanionToolConfigPaths(toolId: string, primaryPath: string): string[] {
  if (toolId === "codex") {
    return [path.join(path.dirname(primaryPath), "auth.json")];
  }
  if (toolId === "gemini") {
    return [path.join(path.dirname(primaryPath), "settings.json")];
  }
  return [];
}

function maskSensitiveConfigText(raw: string): string {
  return raw
    .replace(
      /(["']?(?:ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|OPENAI_API_KEY|GEMINI_API_KEY|api_key|apiKey)["']?\s*[:=]\s*["']?)([^"'\r\n]+)(["']?)/gi,
      (_match, prefix: string, secret: string, suffix: string) => {
        const trimmed = secret.trim();
        if (trimmed.length <= 8) return `${prefix}••••••••${suffix}`;
        return `${prefix}${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}${suffix}`;
      }
    );
}

export async function inspectToolConfigPreview(
  toolId: string,
  primaryPathOverride?: string
): Promise<ToolConfigPreview> {
  const primaryPath = primaryPathOverride ?? getDefaultToolGlobalConfigPath(toolId);
  const allPaths = [primaryPath, ...getCompanionToolConfigPaths(toolId, primaryPath)];
  const files: ToolConfigPreviewFile[] = [];

  for (const filePath of allPaths) {
    try {
      const raw = await fs.readFile(filePath, "utf8");
      files.push({
        path: filePath,
        exists: true,
        content: maskSensitiveConfigText(raw),
      });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        files.push({
          path: filePath,
          exists: false,
          content: "",
        });
      } else {
        files.push({
          path: filePath,
          exists: false,
          content: `(${err instanceof Error ? err.message : String(err)})`,
        });
      }
    }
  }

  return { toolId, files };
}

export async function loadStaticProfilesState(
  stateFilePath?: string
): Promise<StaticProfilesState> {
  const target = stateFilePath ?? getStaticProfilesStatePath();
  try {
    const raw = await fs.readFile(target, "utf8");
    const parsed = JSON.parse(raw) as Partial<StaticProfilesState>;
    if (parsed && typeof parsed === "object" && parsed.profiles && typeof parsed.profiles === "object") {
      return {
        version: 1,
        profiles: parsed.profiles,
      };
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }
  return { version: 1, profiles: {} };
}

export async function saveStaticProfilesState(
  state: StaticProfilesState,
  stateFilePath?: string
): Promise<void> {
  const target = stateFilePath ?? getStaticProfilesStatePath();
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmpPath = `${target}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.rename(tmpPath, target);
}

function getEndpoint(
  config: LoaConfig,
  subscriptionId: string,
  protocol: WireProtocol
): string | undefined {
  const sub = config.subscriptions[subscriptionId];
  if (!sub) return undefined;
  return protocol === "anthropic" ? sub.endpoints.anthropic : sub.endpoints.openai;
}

/**
 * Hydrate an active `StaticRouteRegistry` inside the gateway/daemon from persisted static profiles.
 */
export async function syncStaticRoutesIntoRegistry(
  config: LoaConfig,
  registry: StaticRouteRegistry,
  stateFilePath?: string
): Promise<StaticRouteBinding[]> {
  const state = await loadStaticProfilesState(stateFilePath);
  registry.clear();

  const bindings: StaticRouteBinding[] = [];
  for (const entry of Object.values(state.profiles)) {
    if (entry.mode !== "gateway" || !entry.staticToken) continue;
    const sub = config.subscriptions[entry.subscriptionId];
    if (!sub || !sub.enabled) continue;
    const upstreamBaseUrl = getEndpoint(config, entry.subscriptionId, entry.upstreamProtocol);
    if (!upstreamBaseUrl) continue;

    // Build failover targets from other enabled subscriptions that can serve coding/text
    const fallbackTargets: UpstreamRouteTarget[] = [];
    for (const [otherSubId, otherSub] of Object.entries(config.subscriptions)) {
      if (otherSubId === entry.subscriptionId || !otherSub.enabled) continue;
      const candidateModel = otherSub.models.find(
        (m) => m.capabilities.includes("coding") || m.capabilities.includes("text")
      );
      if (!candidateModel) continue;
      const fbProtocol: WireProtocol | undefined = getEndpoint(config, otherSubId, entry.clientProtocol)
        ? entry.clientProtocol
        : otherSub.endpoints.openai
          ? "openai"
          : otherSub.endpoints.anthropic
            ? "anthropic"
            : undefined;
      if (!fbProtocol) continue;
      const fbUrl = getEndpoint(config, otherSubId, fbProtocol);
      if (!fbUrl) continue;
      fallbackTargets.push({
        subscriptionId: otherSubId,
        modelId: candidateModel.id,
        upstreamProtocol: fbProtocol,
        upstreamBaseUrl: fbUrl,
        secretRef: otherSub.auth.secret_ref,
      });
    }

    const binding: StaticRouteBinding = {
      toolId: entry.toolId,
      token: entry.staticToken,
      subscriptionId: entry.subscriptionId,
      modelId: entry.modelId,
      allowedProtocol: entry.clientProtocol,
      upstreamProtocol: entry.upstreamProtocol,
      upstreamBaseUrl,
      secretRef: sub.auth.secret_ref,
      fallbackTargets,
    };
    registry.set(binding);
    bindings.push(binding);
  }

  return bindings;
}

async function backupExistingFile(
  targetPath: string,
  toolId: string,
  backupsRoot?: string
): Promise<{ existed: boolean; backupPath?: string; existingContent?: string }> {
  try {
    const content = await fs.readFile(targetPath, "utf8");
    const backupDir = path.join(backupsRoot ?? getBackupsDir(), toolId);
    await fs.mkdir(backupDir, { recursive: true });
    const ext = path.extname(targetPath) || ".bak";
    const base = path.basename(targetPath, ext);
    const backupPath = path.join(backupDir, `${base}-${Date.now()}${ext}`);
    await fs.writeFile(backupPath, content, { encoding: "utf8", mode: 0o600 });
    return { existed: true, backupPath, existingContent: content };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { existed: false };
    }
    throw err;
  }
}

function tomlStr(v: string): string {
  return JSON.stringify(v);
}

export async function applyStaticProfile(
  input: ApplyStaticProfileInput,
  deps: {
    config: LoaConfig;
    secretResolver: SecretResolver;
    toolRegistry: ToolRegistry;
    staticRoutes?: StaticRouteRegistry;
  }
): Promise<ApplyStaticProfileResult> {
  const adapter = deps.toolRegistry.get(input.toolId);
  if (!adapter) {
    throw new Error(
      `Unknown tool "${input.toolId}". Supported: ${deps.toolRegistry.listIds().join(", ")}`
    );
  }

  const sub = deps.config.subscriptions[input.subscriptionId];
  if (!sub) {
    throw new Error(`Unknown subscription "${input.subscriptionId}".`);
  }
  if (!sub.enabled) {
    throw new Error(`Subscription "${input.subscriptionId}" is disabled.`);
  }

  const model = resolveModel(sub, input.modelId);
  if (!model) {
    throw new Error(`Model "${input.modelId}" not found under "${input.subscriptionId}".`);
  }

  const toolCfg = deps.config.tools[input.toolId];
  const plan = resolveProtocolPlan(
    sub,
    model,
    adapter.supportedProtocols(),
    toolCfg?.preferred_protocol
  );
  if (!plan) {
    throw new Error(
      `No compatible wire protocol between subscription "${input.subscriptionId}" and tool "${input.toolId}".`
    );
  }

  const mode: StaticSwitchMode = input.mode ?? "gateway";
  if (mode === "direct" && plan.translated) {
    throw new Error(
      `Direct mode cannot bridge ${plan.clientProtocol} -> ${plan.upstreamProtocol} for "${input.toolId}" + "${input.subscriptionId}". Use mode="gateway" so LOA daemon translates protocols.`
    );
  }

  const state = await loadStaticProfilesState(input.stateFilePath);
  const existingEntry = state.profiles[input.toolId];

  const targetConfigPath =
    input.configTargetOverrides?.[input.toolId] ?? getDefaultToolGlobalConfigPath(input.toolId);

  // Preserve original pre-LOA backup if already switched once; otherwise snapshot now
  let backupPath = existingEntry?.backupPath;
  let existedBeforeSwitch = existingEntry?.existedBeforeSwitch ?? false;
  let existingContent: string | undefined;
  let extraFiles: StaticProfileCompanionFile[] | undefined = existingEntry?.extraFiles;

  if (!existingEntry) {
    const snap = await backupExistingFile(targetConfigPath, input.toolId, input.backupsDir);
    existedBeforeSwitch = snap.existed;
    backupPath = snap.backupPath;
    existingContent = snap.existingContent;

    const companionPaths = getCompanionToolConfigPaths(input.toolId, targetConfigPath);
    if (companionPaths.length > 0) {
      extraFiles = [];
      for (const compPath of companionPaths) {
        const compSnap = await backupExistingFile(compPath, input.toolId, input.backupsDir);
        extraFiles.push({
          targetPath: compPath,
          backupPath: compSnap.backupPath,
          existedBeforeSwitch: compSnap.existed,
        });
      }
    }
  } else {
    existingContent = await fs.readFile(targetConfigPath, "utf8").catch(() => undefined);
  }

  let effectiveBaseUrl: string;
  let effectiveApiKey: string;
  let staticToken: string | undefined;
  let warning: string | undefined;

  if (mode === "gateway") {
    const daemonBase =
      input.daemonBaseUrl ??
      `http://${deps.config.daemon.host}:${deps.config.daemon.port}`;
    staticToken = existingEntry?.staticToken ?? `loa_st_${crypto.randomBytes(24).toString("hex")}`;
    effectiveBaseUrl = `${daemonBase.replace(/\/+$/, "")}/s/${encodeURIComponent(input.toolId)}/${plan.clientProtocol}`;
    effectiveApiKey = staticToken;
  } else {
    const directUrl = getEndpoint(deps.config, input.subscriptionId, plan.clientProtocol);
    if (!directUrl) {
      throw new Error(
        `Subscription "${input.subscriptionId}" has no "${plan.clientProtocol}" endpoint for direct mode.`
      );
    }
    effectiveBaseUrl = directUrl;
    effectiveApiKey = await deps.secretResolver.resolve(sub.auth.secret_ref);
    warning =
      "Direct mode writes the resolved API key into the CLI's global config file. Prefer mode='gateway' with `loa daemon start` to keep real keys solely in Keychain.";
  }

  await fs.mkdir(path.dirname(targetConfigPath), { recursive: true });

  if (input.toolId === "claude") {
    let settings: Record<string, unknown> = {};
    if (existingContent) {
      try {
        const parsed = JSON.parse(existingContent) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          settings = parsed as Record<string, unknown>;
        }
      } catch {
        settings = {};
      }
    }
    const prevEnv =
      settings["env"] && typeof settings["env"] === "object" && !Array.isArray(settings["env"])
        ? { ...(settings["env"] as Record<string, unknown>) }
        : {};
    prevEnv["ANTHROPIC_BASE_URL"] = effectiveBaseUrl;
    prevEnv["ANTHROPIC_API_KEY"] = effectiveApiKey;
    prevEnv["ANTHROPIC_MODEL"] = model.id;
    delete prevEnv["ANTHROPIC_AUTH_TOKEN"];
    settings["env"] = prevEnv;
    await fs.writeFile(targetConfigPath, `${JSON.stringify(settings, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  } else if (input.toolId === "opencode") {
    let cfg: Record<string, unknown> = { $schema: "https://opencode.ai/config.json" };
    if (existingContent) {
      try {
        const parsed = JSON.parse(existingContent) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          cfg = parsed as Record<string, unknown>;
        }
      } catch {
        // reset to fresh object
      }
    }
    const providers =
      cfg["provider"] && typeof cfg["provider"] === "object" && !Array.isArray(cfg["provider"])
        ? { ...(cfg["provider"] as Record<string, unknown>) }
        : {};
    providers["loa"] = {
      name: `LOA (${sub.display_name})`,
      npm:
        plan.clientProtocol === "anthropic"
          ? "@ai-sdk/anthropic"
          : "@ai-sdk/openai-compatible",
      options: {
        baseURL: effectiveBaseUrl,
        apiKey: effectiveApiKey,
      },
      models: {
        [model.id]: { name: model.id },
      },
    };
    cfg["provider"] = providers;
    cfg["model"] = `loa/${model.id}`;
    await fs.writeFile(targetConfigPath, `${JSON.stringify(cfg, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  } else if (input.toolId === "codex") {
    const toml = [
      `# Managed by LOA static switch (${new Date().toISOString()})`,
      `# Restore original via: loa switch restore codex`,
      'model_provider = "loa"',
      `model = ${tomlStr(model.id)}`,
      "",
      "[model_providers.loa]",
      `name = ${tomlStr(`LOA (${sub.display_name})`)}`,
      `base_url = ${tomlStr(effectiveBaseUrl)}`,
      'wire_api = "chat"',
      "requires_openai_auth = true",
      "",
    ].join("\n");
    await fs.writeFile(targetConfigPath, toml, { encoding: "utf8", mode: 0o600 });

    const authPath = path.join(path.dirname(targetConfigPath), "auth.json");
    let authObj: Record<string, unknown> = {};
    const existingAuthRaw = await fs.readFile(authPath, "utf8").catch(() => undefined);
    if (existingAuthRaw) {
      try {
        const parsed = JSON.parse(existingAuthRaw) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          authObj = parsed as Record<string, unknown>;
        }
      } catch {
        authObj = {};
      }
    }
    authObj["OPENAI_API_KEY"] = effectiveApiKey;
    await fs.writeFile(authPath, `${JSON.stringify(authObj, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  } else if (input.toolId === "gemini") {
    const managedKeys = new Set(["GOOGLE_GEMINI_BASE_URL", "GEMINI_API_KEY", "GEMINI_MODEL"]);
    const preservedLines: string[] = [];
    if (existingContent) {
      for (const line of existingContent.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("# Managed by LOA")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx > 0 && managedKeys.has(trimmed.slice(0, eqIdx).trim())) {
          continue;
        }
        preservedLines.push(line);
      }
    }
    const envLines = [
      `# Managed by LOA static switch (${new Date().toISOString()})`,
      ...preservedLines,
      `GOOGLE_GEMINI_BASE_URL=${effectiveBaseUrl}`,
      `GEMINI_API_KEY=${effectiveApiKey}`,
      `GEMINI_MODEL=${model.id}`,
      "",
    ];
    await fs.writeFile(targetConfigPath, envLines.join("\n"), {
      encoding: "utf8",
      mode: 0o600,
    });

    const settingsPath = path.join(path.dirname(targetConfigPath), "settings.json");
    let settingsObj: Record<string, unknown> = {};
    const existingSettingsRaw = await fs.readFile(settingsPath, "utf8").catch(() => undefined);
    if (existingSettingsRaw) {
      try {
        const parsed = JSON.parse(existingSettingsRaw) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          settingsObj = parsed as Record<string, unknown>;
        }
      } catch {
        settingsObj = {};
      }
    }
    const security =
      settingsObj["security"] && typeof settingsObj["security"] === "object" && !Array.isArray(settingsObj["security"])
        ? { ...(settingsObj["security"] as Record<string, unknown>) }
        : {};
    const auth =
      security["auth"] && typeof security["auth"] === "object" && !Array.isArray(security["auth"])
        ? { ...(security["auth"] as Record<string, unknown>) }
        : {};
    auth["selectedType"] = "gemini-api-key";
    security["auth"] = auth;
    settingsObj["security"] = security;
    await fs.writeFile(settingsPath, `${JSON.stringify(settingsObj, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  } else if (input.toolId === "kimi") {
    const providerType = plan.clientProtocol === "anthropic" ? "anthropic" : "openai_legacy";
    const maxCtx = model.context_window ?? 200000;
    const toml = [
      `# Managed by LOA static switch (${new Date().toISOString()})`,
      `# Restore original via: loa switch restore kimi`,
      'default_model = "loa_static"',
      "",
      "[providers.loa]",
      `type = ${tomlStr(providerType)}`,
      `base_url = ${tomlStr(effectiveBaseUrl)}`,
      `api_key = ${tomlStr(effectiveApiKey)}`,
      "",
      "[models.loa_static]",
      'provider = "loa"',
      `model = ${tomlStr(model.id)}`,
      `max_context_size = ${maxCtx}`,
      "",
    ].join("\n");
    await fs.writeFile(targetConfigPath, toml, { encoding: "utf8", mode: 0o600 });
  } else {
    throw new Error(`Static switch handler not implemented for tool "${input.toolId}".`);
  }

  const entry: StaticProfileEntry = {
    toolId: input.toolId,
    subscriptionId: input.subscriptionId,
    modelId: model.id,
    mode,
    clientProtocol: plan.clientProtocol,
    upstreamProtocol: plan.upstreamProtocol,
    staticToken,
    targetConfigPath,
    backupPath,
    existedBeforeSwitch,
    extraFiles,
    appliedAt: new Date().toISOString(),
  };

  state.profiles[input.toolId] = entry;
  await saveStaticProfilesState(state, input.stateFilePath);

  if (deps.staticRoutes) {
    await syncStaticRoutesIntoRegistry(deps.config, deps.staticRoutes, input.stateFilePath);
  }

  return { entry, warning };
}

export async function restoreStaticProfile(
  toolId: string,
  options?: {
    stateFilePath?: string;
    config?: LoaConfig;
    staticRoutes?: StaticRouteRegistry;
  }
): Promise<RestoreStaticProfileResult> {
  const state = await loadStaticProfilesState(options?.stateFilePath);
  const entry = state.profiles[toolId];
  if (!entry) {
    throw new Error(`No active LOA static profile recorded for tool "${toolId}".`);
  }

  let restoredFromBackup: string | undefined;
  let removedCreatedFile = false;

  if (entry.existedBeforeSwitch && entry.backupPath) {
    const backupContent = await fs.readFile(entry.backupPath, "utf8");
    await fs.mkdir(path.dirname(entry.targetConfigPath), { recursive: true });
    await fs.writeFile(entry.targetConfigPath, backupContent, "utf8");
    restoredFromBackup = entry.backupPath;
  } else if (!entry.existedBeforeSwitch) {
    await fs.rm(entry.targetConfigPath, { force: true });
    removedCreatedFile = true;
  }

  if (Array.isArray(entry.extraFiles)) {
    for (const comp of entry.extraFiles) {
      if (comp.existedBeforeSwitch && comp.backupPath) {
        const backupContent = await fs.readFile(comp.backupPath, "utf8");
        await fs.mkdir(path.dirname(comp.targetPath), { recursive: true });
        await fs.writeFile(comp.targetPath, backupContent, "utf8");
      } else if (!comp.existedBeforeSwitch) {
        await fs.rm(comp.targetPath, { force: true });
      }
    }
  }

  delete state.profiles[toolId];
  await saveStaticProfilesState(state, options?.stateFilePath);

  if (options?.staticRoutes && options.config) {
    await syncStaticRoutesIntoRegistry(options.config, options.staticRoutes, options.stateFilePath);
  }

  return {
    toolId,
    targetConfigPath: entry.targetConfigPath,
    restoredFromBackup,
    removedCreatedFile,
  };
}
