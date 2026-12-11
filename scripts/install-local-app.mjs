#!/usr/bin/env node
/**
 * Build (optional) and install the locally built macOS LOA.app directly into /Applications,
 * replacing any existing version cleanly without manually mounting a .dmg.
 *
 * Preserves ~/.loa/ data, SQLite ledger, macOS Keychain secrets, and ~/.local/bin/loa symlink.
 *
 * Usage:
 *   pnpm run desktop:install          # install already-built LOA.app
 *   pnpm run desktop:install -- --build  # build first, then install
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const shouldBuild = process.argv.includes("--build");
const shouldOpen = !process.argv.includes("--no-open");

if (process.platform !== "darwin") {
  console.error("desktop:install is only supported on macOS.");
  process.exit(1);
}

if (shouldBuild) {
  console.log("[loa-install-local] Building workspace and macOS desktop app...");
  execFileSync(path.join(ROOT, "node_modules", ".bin", "tsc"), ["-b"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "build-sidecar.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
  });
  execFileSync("pnpm", ["--dir", "apps/desktop", "run", "tauri:build"], {
    cwd: ROOT,
    stdio: "inherit",
  });
}

const candidates = [
  path.join(ROOT, "apps", "desktop", "src-tauri", "target", "release", "bundle", "macos", "LOA.app"),
  path.join(
    ROOT,
    "apps",
    "desktop",
    "src-tauri",
    "target",
    "aarch64-apple-darwin",
    "release",
    "bundle",
    "macos",
    "LOA.app"
  ),
  path.join(
    ROOT,
    "apps",
    "desktop",
    "src-tauri",
    "target",
    "x86_64-apple-darwin",
    "release",
    "bundle",
    "macos",
    "LOA.app"
  ),
];

const builtApp = candidates.find((p) => fs.existsSync(p));
if (!builtApp) {
  console.error(
    "Built LOA.app not found. Run `pnpm run desktop:build` first, or pass `--build`."
  );
  process.exit(1);
}

const targetApp = "/Applications/LOA.app";

console.log("[loa-install-local] Stopping running LOA.app (if any)...");
try {
  execFileSync("osascript", ["-e", 'tell application "LOA" to quit'], {
    stdio: "ignore",
  });
} catch {
  // App may not be running
}

// Wait briefly for graceful sidecar shutdown
await new Promise((r) => setTimeout(r, 800));

console.log(`[loa-install-local] Installing ${path.relative(ROOT, builtApp)} -> ${targetApp}`);
if (fs.existsSync(targetApp)) {
  fs.rmSync(targetApp, { recursive: true, force: true });
}
execFileSync("ditto", [builtApp, targetApp], { stdio: "inherit" });

if (shouldOpen) {
  console.log("[loa-install-local] Launching /Applications/LOA.app...");
  execFileSync("open", ["-a", targetApp], { stdio: "inherit" });
}

console.log("[loa-install-local] Done! ~/.loa/ data and ~/.local/bin/loa symlink remain intact.");
