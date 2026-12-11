import os from "node:os";
import path from "node:path";
import fs from "node:fs";

export function expandHome(inputPath: string): string {
  if (inputPath === "~") {
    return os.homedir();
  }
  if (inputPath.startsWith("~/")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

export function getLoaHomeDir(): string {
  const override = process.env["LOA_HOME"];
  if (override && override.trim().length > 0) {
    return path.resolve(expandHome(override.trim()));
  }
  return path.join(os.homedir(), ".loa");
}

export function getDefaultConfigPath(): string {
  const override = process.env["LOA_CONFIG"];
  if (override && override.trim().length > 0) {
    return path.resolve(expandHome(override.trim()));
  }
  return path.join(getLoaHomeDir(), "config.yaml");
}

export function getDefaultLedgerPath(): string {
  return path.join(getLoaHomeDir(), "usage.jsonl");
}

export function getDefaultDbPath(): string {
  return path.join(getLoaHomeDir(), "loa.db");
}

export function getDaemonPidPath(): string {
  return path.join(getLoaHomeDir(), "daemon.pid");
}

export function getDaemonLogPath(): string {
  return path.join(getLoaHomeDir(), "daemon.log");
}

export function getStaticProfilesStatePath(): string {
  return path.join(getLoaHomeDir(), "static-profiles.json");
}

export function getBackupsDir(): string {
  return path.join(getLoaHomeDir(), "backups");
}

function safeRealpath(p: string): string {
  const resolved = path.resolve(expandHome(p));
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

export function isPathWithinRoots(targetPath: string, allowedRoots: string[]): boolean {
  if (allowedRoots.length === 0) {
    return true;
  }
  const realTarget = safeRealpath(targetPath);
  for (const root of allowedRoots) {
    const realRoot = safeRealpath(root);
    const rel = path.relative(realRoot, realTarget);
    if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
      return true;
    }
  }
  return false;
}
