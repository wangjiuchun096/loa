#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "dist-release");
const RELEASE_DIR = path.join(ROOT, "release");
const shouldPack = process.argv.includes("--pack");

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const version = rootPkg.version;
if (!version) {
  throw new Error("Root package.json is missing `version`.");
}

console.log(`Bundling LOA v${version} into ${OUT_DIR}...`);

await fsp.rm(OUT_DIR, { recursive: true, force: true });
await fsp.mkdir(path.join(OUT_DIR, "bin"), { recursive: true });

// Bundle the entire CLI + core + gateway + runner + mcp-server + daemon into a single ESM executable.
// Only Node.js built-ins (including `node:sqlite`) remain external.
const bundleOut = path.join(OUT_DIR, "bin", "loa.mjs");
await esbuild.build({
  entryPoints: [path.join(ROOT, "packages", "cli", "src", "bin.ts")],
  outfile: bundleOut,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  minify: false,
  sourcemap: false,
  packages: "bundle",
  external: ["node:*"],
  banner: {
    js: [
      'import { createRequire as __loaCreateRequire } from "node:module";',
      'const require = __loaCreateRequire(import.meta.url);',
    ].join("\n"),
  },
  define: {
    "process.env.LOA_BUNDLED": '"1"',
  },
});

// Ensure shebang is at the very first line (esbuild preserves source shebang above banner,
// or if missing/duplicated, normalize it cleanly).
let bundledSrc = await fsp.readFile(bundleOut, "utf8");
bundledSrc = bundledSrc.replace(/^#!\/usr\/bin\/env node\r?\n/gm, "");
bundledSrc = `#!/usr/bin/env node\n${bundledSrc}`;
await fsp.writeFile(bundleOut, bundledSrc, { encoding: "utf8", mode: 0o755 });
await fsp.chmod(bundleOut, 0o755);

// Copy local Web Control Panel static assets
const uiSrc = path.join(ROOT, "packages", "daemon", "ui");
const uiDest = path.join(OUT_DIR, "ui");
await fsp.cp(uiSrc, uiDest, { recursive: true });

// Copy docs metadata for npm package & release tarball
for (const docFile of ["README.md", "CHANGELOG.md", "config.example.yaml"]) {
  const srcPath = path.join(ROOT, docFile);
  if (fs.existsSync(srcPath)) {
    await fsp.copyFile(srcPath, path.join(OUT_DIR, docFile));
  }
}

// Generate clean publishable unscoped package.json (no npm org account required; zero `workspace:*` references)
const publishPkg = {
  name: "loa-cli",
  version,
  description:
    "LOA (Leader of AI) — Local AI asset control plane, protocol gateway, and Meta-MCP dispatcher",
  type: "module",
  license: "MIT",
  engines: {
    node: ">=22.13.0",
  },
  bin: {
    loa: "./bin/loa.mjs",
  },
  files: ["bin/loa.mjs", "ui/**", "README.md", "CHANGELOG.md", "config.example.yaml"],
  keywords: ["ai", "mcp", "claude-code", "opencode", "kimi", "antigravity", "router", "cli"],
};
await fsp.writeFile(
  path.join(OUT_DIR, "package.json"),
  `${JSON.stringify(publishPkg, null, 2)}\n`,
  "utf8"
);

const stat = await fsp.stat(bundleOut);
console.log(
  `Built dist-release/bin/loa.mjs (${(stat.size / 1024).toFixed(1)} KB) + ui/ assets.`
);

if (shouldPack) {
  await fsp.mkdir(RELEASE_DIR, { recursive: true });
  const tarballName = `loa-v${version}-node.tar.gz`;
  const tarballPath = path.join(RELEASE_DIR, tarballName);

  execFileSync("tar", ["-czf", tarballPath, "-C", OUT_DIR, "."], { stdio: "inherit" });

  const tarBytes = await fsp.readFile(tarballPath);
  const sha256 = crypto.createHash("sha256").update(tarBytes).digest("hex");

  await fsp.writeFile(
    path.join(RELEASE_DIR, "SHA256SUMS.txt"),
    `${sha256}  ${tarballName}\n`,
    "utf8"
  );

  const repo = process.env["LOA_GITHUB_REPO"] || "wangjiuchun096/loa";
  const formula = `class Loa < Formula
  desc "Local AI asset control plane, protocol gateway, and Meta-MCP dispatcher"
  homepage "https://github.com/${repo}"
  url "https://github.com/${repo}/releases/download/v${version}/${tarballName}"
  sha256 "${sha256}"
  license "MIT"

  depends_on "node"

  def install
    libexec.install Dir["*"]
    chmod 0755, libexec/"bin/loa.mjs"
    bin.install_symlink libexec/"bin/loa.mjs" => "loa"
  end

  service do
    run [Formula["node"].opt_bin/"node", opt_libexec/"bin/loa.mjs", "daemon", "start", "--foreground"]
    keep_alive true
    log_path var/"log/loa-daemon.log"
    error_log_path var/"log/loa-daemon.log"
  end

  test do
    assert_match "${version}", shell_output("#{bin}/loa --version")
  end
end
`;
  await fsp.writeFile(path.join(RELEASE_DIR, "homebrew-loa.rb"), formula, "utf8");

  console.log(`Packed release artifacts in ${RELEASE_DIR}:`);
  console.log(`  - ${tarballName} (${(tarBytes.length / 1024).toFixed(1)} KB, sha256=${sha256})`);
  console.log("  - SHA256SUMS.txt");
  console.log("  - homebrew-loa.rb");
}
