#!/usr/bin/env node
/**
 * Local development server for LOA Web Control Panel & Daemon API.
 *
 * - Defaults to port 4319 (instead of production 4318) so it can run side-by-side
 *   with an installed /Applications/LOA.app without port conflict.
 * - Serves UI assets directly from `packages/daemon/ui` (refresh browser to see edits).
 * - Does NOT touch `~/.loa/daemon.pid`, leaving production daemon lifecycle untouched.
 *
 * Usage:
 *   pnpm run dev
 *   node scripts/dev-server.mjs --port 4319 [--config /path/to/config.yaml]
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LoaDaemonServer } from "../packages/daemon/dist/index.js";
import { LOA_VERSION } from "../packages/core/dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  let host = "127.0.0.1";
  let port = Number(process.env["LOA_DEV_PORT"] || process.env["PORT"] || 4319);
  let configPath = process.env["LOA_CONFIG"];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === "--port" || arg === "-p") && argv[i + 1]) {
      port = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--host" && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if ((arg === "--config" || arg === "-c") && argv[i + 1]) {
      configPath = argv[i + 1];
      i += 1;
    }
  }
  return { host, port, configPath };
}

const { host, port, configPath } = parseArgs(process.argv.slice(2));
const uiDir = path.join(ROOT, "packages", "daemon", "ui");
const cliScriptPath = path.join(ROOT, "packages", "cli", "dist", "bin.js");

const server = new LoaDaemonServer({
  host,
  port,
  uiDir,
  cliScriptPath,
  configPath,
});

const bound = await server.start(port);
console.log(`[loa-dev] v${LOA_VERSION} running at ${bound.baseUrl}`);
console.log(`[loa-dev] UI dir:  ${uiDir} (edit HTML/CSS/JS and refresh browser)`);
console.log(`[loa-dev] MCP URL: ${bound.baseUrl}/mcp`);
console.log(`[loa-dev] Note:    PID file untouched; safe alongside /Applications/LOA.app`);

const shutdown = async () => {
  console.log("\n[loa-dev] Shutting down...");
  await server.stop().catch(() => undefined);
  process.exit(0);
};

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
