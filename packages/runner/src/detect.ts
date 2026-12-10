import fs from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expandHome } from "@loa-ai/core";

const execFileAsync = promisify(execFile);

async function isExecutableFile(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    await fs.access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function findExecutable(
  binaryName: string,
  configuredBinary: string | undefined,
  extraCandidates: string[]
): Promise<string | undefined> {
  if (configuredBinary && configuredBinary !== "auto") {
    const resolved = path.resolve(expandHome(configuredBinary));
    if (await isExecutableFile(resolved)) {
      return resolved;
    }
    return undefined;
  }

  const pathEntries = (process.env["PATH"] ?? "").split(path.delimiter).filter(Boolean);
  const candidates: string[] = [
    path.join(path.dirname(process.execPath), binaryName),
    ...pathEntries.map((dir) => path.join(dir, binaryName)),
    ...extraCandidates.map((p) => expandHome(p)),
  ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const normalized = path.resolve(candidate);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    if (await isExecutableFile(normalized)) {
      return normalized;
    }
  }

  return undefined;
}

export async function probeBinaryVersion(
  binaryPath: string,
  args: string[] = ["--version"],
  extraEnv?: Record<string, string>
): Promise<string | undefined> {
  try {
    const { stdout, stderr } = await execFileAsync(binaryPath, args, {
      timeout: 5000,
      env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
    });
    const text = (stdout || stderr).trim();
    const firstLine = text.split("\n")[0]?.trim();
    return firstLine || undefined;
  } catch {
    return undefined;
  }
}
