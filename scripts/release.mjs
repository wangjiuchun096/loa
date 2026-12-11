#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CHANGELOG_PATH = path.join(ROOT, "CHANGELOG.md");
const VERSION_TS_PATH = path.join(ROOT, "packages", "core", "src", "version.ts");
const UI_INDEX_PATH = path.join(ROOT, "packages", "daemon", "ui", "index.html");
const TAURI_CONF_PATH = path.join(ROOT, "apps", "desktop", "src-tauri", "tauri.conf.json");
const CARGO_TOML_PATH = path.join(ROOT, "apps", "desktop", "src-tauri", "Cargo.toml");
const CARGO_LOCK_PATH = path.join(ROOT, "apps", "desktop", "src-tauri", "Cargo.lock");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function listWorkspacePackageJsons() {
  const result = [path.join(ROOT, "package.json")];
  for (const dirName of ["packages", "apps"]) {
    const parentDir = path.join(ROOT, dirName);
    if (!fs.existsSync(parentDir)) continue;
    for (const name of fs.readdirSync(parentDir)) {
      const candidate = path.join(parentDir, name, "package.json");
      if (fs.existsSync(candidate)) {
        result.push(candidate);
      }
    }
  }
  return result;
}

function computeNextVersion(current, targetArg) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(current);
  if (!m) throw new Error(`Invalid current version "${current}".`);
  const [, major, minor, patch] = m.map(Number);

  if (targetArg === "patch") return `${major}.${minor}.${patch + 1}`;
  if (targetArg === "minor") return `${major}.${minor + 1}.0`;
  if (targetArg === "major") return `${major + 1}.0.0`;
  if (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(targetArg)) {
    return targetArg;
  }
  throw new Error(`Invalid version target "${targetArg}". Use patch | minor | major | X.Y.Z`);
}

function collectCommitsSinceLastTag() {
  try {
    const lastTag = execFileSync("git", ["describe", "--tags", "--abbrev=0"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const log = execFileSync("git", ["log", `${lastTag}..HEAD`, "--pretty=format:%s"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    return log ? log.split("\n") : [];
  } catch {
    return [];
  }
}

function rollChangelog(nextVersion, dryRun) {
  if (!fs.existsSync(CHANGELOG_PATH)) {
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const raw = fs.readFileSync(CHANGELOG_PATH, "utf8");

  if (raw.includes(`## [${nextVersion}]`)) {
    console.log(`CHANGELOG.md already contains section [${nextVersion}]; leaving untouched.`);
    return;
  }

  const unreleasedRe = /## \[Unreleased\]\s*\n([\s\S]*?)(?=\n## \[|$)/;
  const match = unreleasedRe.exec(raw);
  if (!match) {
    throw new Error("CHANGELOG.md is missing an `## [Unreleased]` section.");
  }

  let body = match[1].trim();
  if (!body) {
    const commits = collectCommitsSinceLastTag();
    const bullets =
      commits.length > 0
        ? commits.map((c) => `- ${c}`).join("\n")
        : "- Maintenance release.";
    body = `### Changed\n\n${bullets}`;
  }

  const replacement = `## [Unreleased]\n\n## [${nextVersion}] - ${today}\n\n${body}\n`;
  const updated = raw.replace(unreleasedRe, replacement);

  if (!dryRun) {
    fs.writeFileSync(CHANGELOG_PATH, updated, "utf8");
  }
}

function extractReleaseNotes(version) {
  const clean = version.replace(/^v/i, "");
  const raw = fs.readFileSync(CHANGELOG_PATH, "utf8");
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`## \\[${escaped}\\][^\\n]*\\n([\\s\\S]*?)(?=\\n## \\[|$)`);
  const match = re.exec(raw);
  if (!match) {
    throw new Error(`Version [${clean}] not found in CHANGELOG.md.`);
  }
  return match[1].trim();
}

const [cmd, arg, ...rest] = process.argv.slice(2);
const dryRun = rest.includes("--dry-run");

if (cmd === "bump") {
  if (!arg) {
    console.error("Usage: node scripts/release.mjs bump <patch|minor|major|X.Y.Z> [--dry-run]");
    process.exit(1);
  }
  const rootPkg = readJson(path.join(ROOT, "package.json"));
  const nextVersion = computeNextVersion(rootPkg.version, arg);
  const pkgFiles = listWorkspacePackageJsons();

  console.log(`${dryRun ? "[DRY-RUN] " : ""}Bumping LOA version: ${rootPkg.version} -> ${nextVersion}`);
  for (const file of pkgFiles) {
    const json = readJson(file);
    json.version = nextVersion;
    if (!dryRun) {
      writeJson(file, json);
    }
    console.log(`  updated ${path.relative(ROOT, file)}`);
  }

  const versionTs = fs.readFileSync(VERSION_TS_PATH, "utf8");
  const nextVersionTs = versionTs.replace(
    /export const LOA_VERSION = "[^"]+";/,
    `export const LOA_VERSION = "${nextVersion}";`
  );
  if (!dryRun) {
    fs.writeFileSync(VERSION_TS_PATH, nextVersionTs, "utf8");
  }
  console.log(`  updated ${path.relative(ROOT, VERSION_TS_PATH)}`);

  if (fs.existsSync(UI_INDEX_PATH)) {
    const indexHtml = fs.readFileSync(UI_INDEX_PATH, "utf8");
    const nextIndexHtml = indexHtml.replace(
      /(<span id="sidebar-version">)v[^<]+(<\/span>)/,
      `$1v${nextVersion}$2`
    );
    if (!dryRun && nextIndexHtml !== indexHtml) {
      fs.writeFileSync(UI_INDEX_PATH, nextIndexHtml, "utf8");
    }
    console.log(`  updated ${path.relative(ROOT, UI_INDEX_PATH)}`);
  }

  if (fs.existsSync(TAURI_CONF_PATH)) {
    const tauriConf = readJson(TAURI_CONF_PATH);
    tauriConf.version = nextVersion;
    if (!dryRun) {
      writeJson(TAURI_CONF_PATH, tauriConf);
    }
    console.log(`  updated ${path.relative(ROOT, TAURI_CONF_PATH)}`);
  }

  if (fs.existsSync(CARGO_TOML_PATH)) {
    const cargoToml = fs.readFileSync(CARGO_TOML_PATH, "utf8");
    const nextCargo = cargoToml.replace(
      /^version = "[^"]+"/m,
      `version = "${nextVersion}"`
    );
    if (!dryRun) {
      fs.writeFileSync(CARGO_TOML_PATH, nextCargo, "utf8");
    }
    console.log(`  updated ${path.relative(ROOT, CARGO_TOML_PATH)}`);
  }

  if (fs.existsSync(CARGO_LOCK_PATH)) {
    const cargoLock = fs.readFileSync(CARGO_LOCK_PATH, "utf8");
    const nextCargoLock = cargoLock.replace(
      /(\[\[package\]\]\nname = "loa-desktop"\nversion = ")[^"]+(")/,
      `$1${nextVersion}$2`
    );
    if (!dryRun && nextCargoLock !== cargoLock) {
      fs.writeFileSync(CARGO_LOCK_PATH, nextCargoLock, "utf8");
    }
    console.log(`  updated ${path.relative(ROOT, CARGO_LOCK_PATH)}`);
  }

  rollChangelog(nextVersion, dryRun);
  console.log("  updated CHANGELOG.md");

  console.log("\nNext steps to cut the release:");
  console.log("  1. Review CHANGELOG.md and refine user-facing notes");
  console.log("  2. Run: pnpm run typecheck && pnpm run build && pnpm run test && pnpm run desktop:build");
  console.log(`  3. Run: git add -A && git commit -m "chore(release): v${nextVersion}" && git tag -a v${nextVersion} -m "Release v${nextVersion}"`);
  console.log(`  4. Push: git push origin main --follow-tags`);
} else if (cmd === "notes") {
  const version = arg || readJson(path.join(ROOT, "package.json")).version;
  process.stdout.write(`${extractReleaseNotes(version)}\n`);
} else {
  console.error("Usage:");
  console.error("  node scripts/release.mjs bump <patch|minor|major|X.Y.Z> [--dry-run]");
  console.error("  node scripts/release.mjs notes [version]");
  process.exit(1);
}
