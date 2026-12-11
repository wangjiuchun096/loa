import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { getDaemonLogPath, getDaemonPidPath, getSelfSpawnSpec } from "@loa-ai/core";

const execFileAsync = promisify(execFile);

export const LAUNCH_AGENT_LABEL = "ai.loa.daemon";

export interface DaemonPidRecord {
  pid: number;
  host: string;
  port: number;
  startedAt: string;
  version: string;
  configPath?: string;
}

export interface DaemonRuntimeStatus {
  running: boolean;
  healthy: boolean;
  pid?: number;
  host: string;
  port: number;
  baseUrl: string;
  startedAt?: string;
  version?: string;
  logPath: string;
  pidPath: string;
  launchAgentInstalled: boolean;
  launchAgentPath: string;
}

export function getLaunchAgentPath(): string {
  return path.join(os.homedir(), "Library", "LaunchAgents", `${LAUNCH_AGENT_LABEL}.plist`);
}

export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

export async function readDaemonPidFile(pidPath?: string): Promise<DaemonPidRecord | null> {
  const target = pidPath ?? getDaemonPidPath();
  try {
    const raw = await fsp.readFile(target, "utf8");
    const parsed = JSON.parse(raw) as Partial<DaemonPidRecord>;
    if (typeof parsed.pid === "number" && typeof parsed.port === "number") {
      return {
        pid: parsed.pid,
        host: parsed.host ?? "127.0.0.1",
        port: parsed.port,
        startedAt: parsed.startedAt ?? "",
        version: parsed.version ?? "",
        configPath: parsed.configPath,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function writeDaemonPidFile(
  record: DaemonPidRecord,
  pidPath?: string
): Promise<void> {
  const target = pidPath ?? getDaemonPidPath();
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

export async function removeDaemonPidFile(pidPath?: string): Promise<void> {
  const target = pidPath ?? getDaemonPidPath();
  await fsp.rm(target, { force: true }).catch(() => undefined);
}

export async function probeDaemonHealth(baseUrl: string, timeoutMs = 1500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/health`, {
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { status?: string };
    return json.status === "ok";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function getDaemonStatus(options?: {
  host?: string;
  port?: number;
  pidPath?: string;
  logPath?: string;
}): Promise<DaemonRuntimeStatus> {
  const pidPath = options?.pidPath ?? getDaemonPidPath();
  const logPath = options?.logPath ?? getDaemonLogPath();
  const launchAgentPath = getLaunchAgentPath();
  const launchAgentInstalled = fs.existsSync(launchAgentPath);

  const rec = await readDaemonPidFile(pidPath);
  const host = rec?.host ?? options?.host ?? "127.0.0.1";
  const port = rec?.port ?? options?.port ?? 4318;
  const baseUrl = `http://${host}:${port}`;

  if (rec && isProcessAlive(rec.pid)) {
    const healthy = await probeDaemonHealth(baseUrl);
    return {
      running: true,
      healthy,
      pid: rec.pid,
      host,
      port,
      baseUrl,
      startedAt: rec.startedAt,
      version: rec.version,
      logPath,
      pidPath,
      launchAgentInstalled,
      launchAgentPath,
    };
  }

  // Fallback health probe in case daemon was started externally (e.g. launchd or another terminal)
  const healthyWithoutPid = await probeDaemonHealth(baseUrl);
  return {
    running: healthyWithoutPid,
    healthy: healthyWithoutPid,
    host,
    port,
    baseUrl,
    logPath,
    pidPath,
    launchAgentInstalled,
    launchAgentPath,
  };
}

export async function startDaemonDetached(options: {
  cliScriptPath: string;
  host?: string;
  port?: number;
  configPath?: string;
  pidPath?: string;
  logPath?: string;
}): Promise<DaemonRuntimeStatus> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 4318;
  const logPath = options.logPath ?? getDaemonLogPath();

  const current = await getDaemonStatus({ host, port, pidPath: options.pidPath, logPath });
  if (current.running && current.healthy) {
    return current;
  }

  await fsp.mkdir(path.dirname(logPath), { recursive: true });
  const logFd = fs.openSync(logPath, "a");

  const spawnSpec = getSelfSpawnSpec(options.cliScriptPath);
  const args = [
    ...spawnSpec.prefixArgs,
    "daemon",
    "start",
    "--foreground",
    "--host",
    host,
    "--port",
    String(port),
  ];
  if (options.configPath) {
    args.push("--config", options.configPath);
  }

  const child = spawn(spawnSpec.command, args, {
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: process.env,
  });
  child.unref();
  fs.closeSync(logFd);

  const baseUrl = `http://${host}:${port}`;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
    if (await probeDaemonHealth(baseUrl, 800)) {
      return getDaemonStatus({ host, port, pidPath: options.pidPath, logPath });
    }
  }

  throw new Error(
    `LOA daemon failed to become healthy on ${baseUrl} within 8s. Inspect logs at ${logPath}.`
  );
}

export async function stopDaemon(options?: {
  pidPath?: string;
}): Promise<{ stopped: boolean; pid?: number; message: string }> {
  const pidPath = options?.pidPath ?? getDaemonPidPath();
  const rec = await readDaemonPidFile(pidPath);
  if (!rec) {
    return { stopped: false, message: "No LOA daemon PID file found." };
  }

  if (!isProcessAlive(rec.pid)) {
    await removeDaemonPidFile(pidPath);
    return { stopped: false, pid: rec.pid, message: `Cleaned up stale PID file (pid ${rec.pid}).` };
  }

  process.kill(rec.pid, "SIGTERM");
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (!isProcessAlive(rec.pid)) {
      await removeDaemonPidFile(pidPath);
      return { stopped: true, pid: rec.pid, message: `Stopped LOA daemon (pid ${rec.pid}).` };
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  try {
    process.kill(rec.pid, "SIGKILL");
  } catch {
    // ignore if exited right before SIGKILL
  }
  await removeDaemonPidFile(pidPath);
  return { stopped: true, pid: rec.pid, message: `Force-stopped LOA daemon (pid ${rec.pid}).` };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function generateLaunchAgentPlist(options: {
  nodePath: string;
  cliScriptPath?: string;
  host: string;
  port: number;
  logPath: string;
  configPath?: string;
}): string {
  const programArgs = [
    options.nodePath,
    ...(options.cliScriptPath ? [options.cliScriptPath] : []),
    "daemon",
    "start",
    "--foreground",
    "--host",
    options.host,
    "--port",
    String(options.port),
  ];
  if (options.configPath) {
    programArgs.push("--config", options.configPath);
  }

  const envPath = Array.from(
    new Set([
      path.dirname(options.nodePath),
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
      ...(process.env["PATH"] ?? "").split(":").filter(Boolean),
    ])
  ).join(":");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LAUNCH_AGENT_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${programArgs.map((arg) => `    <string>${escapeXml(arg)}</string>`).join("\n")}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${escapeXml(envPath)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(options.logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(options.logPath)}</string>
</dict>
</plist>
`;
}

export async function installLaunchAgent(options: {
  cliScriptPath: string;
  host?: string;
  port?: number;
  configPath?: string;
}): Promise<{ plistPath: string; loaded: boolean; note?: string }> {
  if (process.platform !== "darwin") {
    throw new Error("LaunchAgent installation is only supported on macOS (darwin).");
  }

  const plistPath = getLaunchAgentPath();
  const logPath = getDaemonLogPath();
  await fsp.mkdir(path.dirname(plistPath), { recursive: true });
  await fsp.mkdir(path.dirname(logPath), { recursive: true });

  const spawnSpec = getSelfSpawnSpec(options.cliScriptPath);
  const plistXml = generateLaunchAgentPlist({
    nodePath: spawnSpec.command,
    cliScriptPath: spawnSpec.prefixArgs[0],
    host: options.host ?? "127.0.0.1",
    port: options.port ?? 4318,
    logPath,
    configPath: options.configPath,
  });

  await fsp.writeFile(plistPath, plistXml, "utf8");

  const uid = process.getuid?.();
  if (uid === undefined) {
    return { plistPath, loaded: false, note: "Could not resolve UID for launchctl." };
  }

  try {
    await execFileAsync("launchctl", ["bootout", `gui/${uid}`, plistPath]).catch(() => undefined);
    await execFileAsync("launchctl", ["bootstrap", `gui/${uid}`, plistPath]);
    return { plistPath, loaded: true };
  } catch (err) {
    return {
      plistPath,
      loaded: false,
      note: `Plist written, but launchctl bootstrap failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function uninstallLaunchAgent(): Promise<{ plistPath: string; removed: boolean }> {
  if (process.platform !== "darwin") {
    throw new Error("LaunchAgent uninstallation is only supported on macOS (darwin).");
  }
  const plistPath = getLaunchAgentPath();
  const uid = process.getuid?.();
  if (uid !== undefined) {
    await execFileAsync("launchctl", ["bootout", `gui/${uid}`, plistPath]).catch(() => undefined);
  }
  const existed = fs.existsSync(plistPath);
  await fsp.rm(plistPath, { force: true });
  return { plistPath, removed: existed };
}
