#!/usr/bin/env node
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SEA_WORK_DIR = path.join(ROOT, "build-sea");
const BINARIES_DIR = path.join(ROOT, "apps", "desktop", "src-tauri", "binaries");

function resolveMacTargetTriple() {
  if (process.env["LOA_TARGET_TRIPLE"]) {
    return process.env["LOA_TARGET_TRIPLE"];
  }
  if (process.platform === "darwin") {
    return process.arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
  }
  if (process.platform === "linux") {
    return process.arch === "arm64" ? "aarch64-unknown-linux-gnu" : "x86_64-unknown-linux-gnu";
  }
  throw new Error(`Unsupported platform for LOA SEA sidecar: ${process.platform}/${process.arch}`);
}

const targetTriple = resolveMacTargetTriple();
const sidecarName = `loa-engine-${targetTriple}`;
const sidecarOut = path.join(BINARIES_DIR, sidecarName);

console.log(`Building standalone Node SEA Sidecar: ${sidecarName}`);

await fsp.rm(SEA_WORK_DIR, { recursive: true, force: true });
await fsp.mkdir(SEA_WORK_DIR, { recursive: true });
await fsp.mkdir(BINARIES_DIR, { recursive: true });

// 1. Bundle CLI + core + gateway + runner + mcp-server + daemon into a single CommonJS file (required by Node SEA)
const cjsEntry = path.join(SEA_WORK_DIR, "loa-sea.cjs");
await esbuild.build({
  entryPoints: [path.join(ROOT, "packages", "cli", "src", "bin.ts")],
  outfile: cjsEntry,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  minify: false,
  sourcemap: false,
  packages: "bundle",
  external: ["node:*"],
  define: {
    "import.meta.url": "undefined",
    "process.env.LOA_SEA_BUNDLE": '"1"',
  },
});

// Strip leading shebang if present (Node SEA evaluates the main script directly)
let cjsSrc = await fsp.readFile(cjsEntry, "utf8");
cjsSrc = cjsSrc.replace(/^#!\/usr\/bin\/env node\r?\n/, "");
await fsp.writeFile(cjsEntry, cjsSrc, "utf8");

// 2. Embed local Web Control Panel UI files as native Node SEA assets
const uiDir = path.join(ROOT, "packages", "daemon", "ui");
const assets = {};
function collectUiAssets(dir, prefix = "") {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      collectUiAssets(fullPath, relPath);
    } else if (entry.isFile()) {
      assets[`ui/${relPath}`] = fullPath;
    }
  }
}
if (fs.existsSync(uiDir)) {
  collectUiAssets(uiDir);
}

const seaBlob = path.join(SEA_WORK_DIR, "sea-prep.blob");
const seaConfigPath = path.join(SEA_WORK_DIR, "sea-config.json");
const seaConfig = {
  main: cjsEntry,
  output: seaBlob,
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false,
  assets,
};
await fsp.writeFile(seaConfigPath, `${JSON.stringify(seaConfig, null, 2)}\n`, "utf8");

execFileSync(process.execPath, ["--experimental-sea-config", seaConfigPath], {
  stdio: "inherit",
});

// 3. Copy the Node binary and inject NODE_SEA_BLOB
await fsp.copyFile(process.execPath, sidecarOut);
await fsp.chmod(sidecarOut, 0o755);

if (process.platform === "darwin") {
  execFileSync("codesign", ["--remove-signature", sidecarOut], { stdio: "inherit" });
}

const postjectBin = path.join(ROOT, "node_modules", ".bin", "postject");
const postjectArgs = [
  sidecarOut,
  "NODE_SEA_BLOB",
  seaBlob,
  "--sentinel-fuse",
  "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
];
if (process.platform === "darwin") {
  postjectArgs.push("--macho-segment-name", "NODE_SEA");
}
execFileSync(postjectBin, postjectArgs, { stdio: "inherit" });

if (process.platform === "darwin") {
  execFileSync("codesign", ["--sign", "-", sidecarOut], { stdio: "inherit" });
}

// 4. Verify the standalone binary executes cleanly with zero external Node dependency
const versionOut = execFileSync(sidecarOut, ["--version"], { encoding: "utf8" }).trim();
const stat = await fsp.stat(sidecarOut);
console.log(
  `Successfully built ${path.relative(ROOT, sidecarOut)} (${(stat.size / (1024 * 1024)).toFixed(1)} MB) — verified --version = ${versionOut}`
);
