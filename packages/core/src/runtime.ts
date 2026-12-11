import { createRequire } from "node:module";

interface NodeSeaModule {
  isSea(): boolean;
  getRawAsset(key: string): ArrayBuffer;
}

let cachedSea: NodeSeaModule | null | undefined;

function getSeaModule(): NodeSeaModule | null {
  if (cachedSea !== undefined) return cachedSea;
  try {
    // In Node SEA (CJS), global/module `require` is natively available and handles `node:sea`.
    // In ESM, fall back to `createRequire(import.meta.url)`.
    const req =
      typeof require === "function"
        ? require
        : import.meta.url
          ? createRequire(import.meta.url)
          : null;
    if (!req) {
      cachedSea = null;
      return null;
    }
    const mod = req("node:sea") as NodeSeaModule;
    cachedSea = typeof mod?.isSea === "function" ? mod : null;
  } catch {
    cachedSea = null;
  }
  return cachedSea;
}

export function isStandaloneBinary(): boolean {
  try {
    return Boolean(getSeaModule()?.isSea());
  } catch {
    return false;
  }
}

export function readEmbeddedAsset(key: string): Buffer | undefined {
  const sea = getSeaModule();
  if (!sea || !sea.isSea()) return undefined;
  try {
    const raw = sea.getRawAsset(key);
    return Buffer.from(raw);
  } catch {
    return undefined;
  }
}

export interface SelfSpawnSpec {
  command: string;
  prefixArgs: string[];
  isStandalone: boolean;
}

/**
 * Resolve how to re-invoke LOA (for detached daemon, LaunchAgent, or Stdio MCP).
 * - In standalone Node SEA / Tauri Sidecar binary mode: invoke `process.execPath` directly with no script arg.
 * - In Node script mode (monorepo or npm): invoke `process.execPath` with `[scriptPath]`.
 */
export function getSelfSpawnSpec(entryScriptPath?: string): SelfSpawnSpec {
  if (isStandaloneBinary()) {
    return {
      command: process.execPath,
      prefixArgs: [],
      isStandalone: true,
    };
  }
  const script = entryScriptPath || process.argv[1] || "";
  return {
    command: process.execPath,
    prefixArgs: script ? [script] : [],
    isStandalone: false,
  };
}
