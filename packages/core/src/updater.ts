import fs from "node:fs";
import path from "node:path";
import { getLoaHomeDir } from "./paths.js";
import { LOA_GITHUB_REPO, LOA_PACKAGE_NAME, LOA_VERSION } from "./version.js";

export type InstallMethod =
  | "desktop_app"
  | "homebrew"
  | "tarball"
  | "pnpm_global"
  | "npm_global"
  | "source_checkout";

export interface InstallEnvironmentInfo {
  currentVersion: string;
  installMethod: InstallMethod;
  executablePath: string;
  upgradeCommand: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion?: string;
  updateAvailable: boolean;
  installMethod: InstallMethod;
  upgradeCommand: string;
  releaseUrl?: string;
  releaseNotes?: string;
  checkedSource?: string;
  error?: string;
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease?: string;
}

export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^v/i, "");
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(cleaned);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4],
  };
}

/**
 * Returns >0 if `a > b`, <0 if `a < b`, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    return a.localeCompare(b);
  }
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  if (pa.prerelease && pb.prerelease) return pa.prerelease.localeCompare(pb.prerelease);
  return 0;
}

export function detectInstallMethod(entryFilePath: string): InstallEnvironmentInfo {
  let resolved = entryFilePath;
  try {
    resolved = fs.realpathSync(entryFilePath);
  } catch {
    resolved = path.resolve(entryFilePath);
  }

  const appDir = path.join(getLoaHomeDir(), "app");
  let method: InstallMethod;

  if (resolved.includes(".app/Contents/")) {
    method = "desktop_app";
  } else if (resolved.includes("/Cellar/") || resolved.includes("/homebrew/")) {
    method = "homebrew";
  } else if (resolved.startsWith(appDir)) {
    method = "tarball";
  } else if (resolved.includes("pnpm/global") || resolved.includes(".pnpm")) {
    method = "pnpm_global";
  } else if (resolved.includes("node_modules")) {
    method = "npm_global";
  } else {
    method = "source_checkout";
  }

  const upgradeCommands: Record<InstallMethod, string> = {
    desktop_app: "Open LOA Desktop App -> Check for Updates (or `brew upgrade --cask loa`)",
    homebrew: "brew upgrade --cask loa",
    tarball: `curl -fsSL https://raw.githubusercontent.com/${LOA_GITHUB_REPO}/main/scripts/install.sh | sh`,
    pnpm_global: `pnpm add -g ${LOA_PACKAGE_NAME}@latest`,
    npm_global: `npm install -g ${LOA_PACKAGE_NAME}@latest`,
    source_checkout: "git pull && pnpm install && pnpm run build",
  };

  return {
    currentVersion: LOA_VERSION,
    installMethod: method,
    executablePath: resolved,
    upgradeCommand: upgradeCommands[method],
  };
}

export async function checkForUpdates(options: {
  entryFilePath: string;
  currentVersion?: string;
  timeoutMs?: number;
}): Promise<UpdateCheckResult> {
  const currentVersion = options.currentVersion ?? LOA_VERSION;
  const envInfo = detectInstallMethod(options.entryFilePath);
  const timeoutMs = options.timeoutMs ?? 8000;

  const customUrl = process.env["LOA_UPDATE_CHECK_URL"];
  const repo = process.env["LOA_GITHUB_REPO"] || LOA_GITHUB_REPO;
  const githubUrl = customUrl || `https://api.github.com/repos/${repo}/releases/latest`;
  const npmUrl = `https://registry.npmjs.org/${encodeURIComponent(LOA_PACKAGE_NAME)}/latest`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Only query npm when explicitly installed via npm/pnpm; desktop/source/homebrew installs
    // strictly check GitHub Releases so an unrelated npm package name can never mask newer releases.
    const urls =
      envInfo.installMethod === "npm_global" || envInfo.installMethod === "pnpm_global"
        ? [
            { source: "npm", url: npmUrl },
            { source: "github", url: githubUrl },
          ]
        : [{ source: "github", url: githubUrl }];

    let lastErr: string | undefined;
    for (const target of urls) {
      try {
        const res = await fetch(target.url, {
          headers: {
            accept: "application/json",
            "user-agent": `loa/${currentVersion}`,
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          lastErr = `${target.source}: HTTP ${res.status}`;
          continue;
        }
        const json = (await res.json()) as Record<string, unknown>;
        const rawTag =
          target.source === "npm"
            ? String(json["version"] ?? "")
            : String(json["tag_name"] ?? json["version"] ?? "");
        const parsed = parseSemver(rawTag);
        if (!parsed) {
          lastErr = `${target.source}: invalid version "${rawTag}"`;
          continue;
        }
        const normalizedLatest = `${parsed.major}.${parsed.minor}.${parsed.patch}${
          parsed.prerelease ? `-${parsed.prerelease}` : ""
        }`;
        const releaseUrl =
          typeof json["html_url"] === "string"
            ? json["html_url"]
            : `https://github.com/${repo}/releases/tag/v${normalizedLatest}`;
        const releaseNotes =
          typeof json["body"] === "string" && json["body"].trim().length > 0
            ? json["body"].trim()
            : undefined;

        return {
          currentVersion,
          latestVersion: normalizedLatest,
          updateAvailable: compareSemver(normalizedLatest, currentVersion) > 0,
          installMethod: envInfo.installMethod,
          upgradeCommand: envInfo.upgradeCommand,
          releaseUrl,
          releaseNotes,
          checkedSource: target.source,
        };
      } catch (err) {
        lastErr = `${target.source}: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    return {
      currentVersion,
      updateAvailable: false,
      installMethod: envInfo.installMethod,
      upgradeCommand: envInfo.upgradeCommand,
      error: lastErr ?? "Unable to reach release registry (offline or unpublished).",
    };
  } finally {
    clearTimeout(timer);
  }
}
