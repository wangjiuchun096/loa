import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { LoaConfigSchema, type LoaConfig } from "./schema.js";
import { expandHome, getDefaultConfigPath } from "./paths.js";

export interface LoadedConfig {
  config: LoaConfig;
  path: string;
}

export async function loadConfig(explicitPath?: string): Promise<LoadedConfig> {
  const targetPath = path.resolve(expandHome(explicitPath ?? getDefaultConfigPath()));
  let raw: string;
  try {
    raw = await fs.readFile(targetPath, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error(
        `LOA config file not found at ${targetPath}. Run \`loa init\` to create a starter config.`
      );
    }
    throw err;
  }

  const parsed = YAML.parse(raw);
  const result = LoaConfigSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid LOA config at ${targetPath}:\n${issues}`);
  }

  return { config: result.data, path: targetPath };
}

export async function configExists(explicitPath?: string): Promise<boolean> {
  const targetPath = path.resolve(expandHome(explicitPath ?? getDefaultConfigPath()));
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function saveConfig(
  config: LoaConfig,
  explicitPath?: string
): Promise<{ path: string; backupPath?: string }> {
  const validated = LoaConfigSchema.parse(config);
  const targetPath = path.resolve(expandHome(explicitPath ?? getDefaultConfigPath()));
  await fs.mkdir(path.dirname(targetPath), { recursive: true });

  let backupPath: string | undefined;
  try {
    const existing = await fs.readFile(targetPath, "utf8");
    backupPath = `${targetPath}.bak-${Date.now()}`;
    await fs.writeFile(backupPath, existing, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }

  const header =
    "# LOA (Leader of AI) Configuration\n" +
    "# Credentials are NEVER stored in plaintext here; use `env:VAR_NAME` or `keychain:loa/<name>`.\n\n";
  const yamlText = `${header}${YAML.stringify(validated, { lineWidth: 120 })}`;
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, yamlText, "utf8");
  await fs.rename(tmpPath, targetPath);

  return { path: targetPath, backupPath };
}

export function generateDefaultConfigYaml(): string {
  return `# LOA (Leader of AI) Configuration
# Credentials are NEVER stored in plaintext here; use \`env:VAR_NAME\` or \`keychain:loa/<name>\`.

version: 1

defaults:
  artifact_dir: "~/.loa/artifacts"
  run_log_dir: "~/.loa/runs"
  agent_timeout_sec: 300
  max_output_chars: 16000
  allowed_cwd_roots:
    - "~/Desktop"
    - "~/Projects"
    - "/tmp"

daemon:
  host: "127.0.0.1"
  port: 4318
  static_routes_enabled: true

subscriptions:
  minimax-token-plan:
    display_name: "MiniMax Token Plan"
    provider_type: "minimax"
    enabled: true
    auth:
      secret_ref: "keychain:loa/minimax-token-plan"
    endpoints:
      anthropic: "https://api.minimaxi.com/anthropic"
      openai: "https://api.minimaxi.com/v1"
    quota:
      source: "minimax_token_plan_api"
      endpoint: "https://api.minimaxi.com/v1/api/openplatform/coding_plan/remains"
      reset_cycle: "rolling_5h_and_weekly"
    models:
      - id: "MiniMax-M3"
        alias: "minimax-m3"
        capabilities: ["text", "coding"]
        preferred_protocol: "anthropic"
        context_window: 200000

  volc-agent-plan:
    display_name: "火山引擎 Agent Plan"
    provider_type: "volcengine_ark"
    enabled: true
    auth:
      secret_ref: "keychain:loa/volc-agent-plan"
    endpoints:
      anthropic: "https://ark.cn-beijing.volces.com/api/plan"
      openai: "https://ark.cn-beijing.volces.com/api/plan/v3"
      image_gen: "https://ark.cn-beijing.volces.com/api/plan/v3/images/generations"
    quota:
      source: "volc_arkcli"
      product: "agent-plan"
      reset_cycle: "rolling_5h_weekly_and_monthly"
    models:
      - id: "doubao-seed-2.1-pro"
        alias: "doubao-code"
        capabilities: ["text", "coding"]
        preferred_protocol: "openai"
        context_window: 256000
      - id: "doubao-seedream-5.0-pro"
        alias: "seedream-5"
        capabilities: ["image_gen"]
        preferred_protocol: "volc_image"
        defaults:
          size: "2048x2048"

tools:
  opencode:
    enabled: true
    binary: "auto"
    preferred_protocol: "openai"
    default_permission: "workspace_write"
  kimi:
    enabled: true
    binary: "auto"
    preferred_protocol: "openai"
    default_permission: "workspace_write"
  claude:
    enabled: true
    binary: "auto"
    preferred_protocol: "anthropic"
    default_permission: "workspace_write"

primary_tool:
  name: "antigravity"
  mcp_config_path: "~/.gemini/config/mcp_config.json"
  skill_path: "~/.gemini/config/skills/loa-assets/SKILL.md"
`;
}
