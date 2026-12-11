#!/usr/bin/env sh
set -eu

# LOA (Leader of AI) Installer & Upgrader
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/wangjiuchun096/loa/main/scripts/install.sh | sh
#   LOA_VERSION=0.2.0 sh scripts/install.sh
#   LOA_TARBALL=./release/loa-v0.2.0-node.tar.gz sh scripts/install.sh

REPO="${LOA_GITHUB_REPO:-wangjiuchun096/loa}"
LOA_HOME="${LOA_HOME:-$HOME/.loa}"
APP_ROOT="$LOA_HOME/app"
RELEASES_DIR="$APP_ROOT/releases"
CURRENT_LINK="$APP_ROOT/current"
BIN_DIR="${LOA_BIN_DIR:-$HOME/.local/bin}"

info() {
  printf "[loa-install] %s\n" "$1"
}

fail() {
  printf "[loa-install] ERROR: %s\n" "$1" >&2
  exit 1
}

check_node() {
  command -v node >/dev/null 2>&1 || fail "Node.js >= 22.13.0 is required. Install via Homebrew (\`brew install node\`) or nvm."
  NODE_VER="$(node -p 'process.versions.node')"
  NODE_MAJOR="$(printf "%s" "$NODE_VER" | cut -d. -f1)"
  NODE_MINOR="$(printf "%s" "$NODE_VER" | cut -d. -f2)"
  if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 13 ]; }; then
    fail "Detected Node.js v$NODE_VER, but LOA requires Node.js >= 22.13.0 (for built-in node:sqlite)."
  fi
  info "Detected Node.js v$NODE_VER"
}

sha256_file() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    fail "Neither shasum nor sha256sum is available for checksum verification."
  fi
}

resolve_latest_version() {
  if [ -n "${LOA_VERSION:-}" ]; then
    printf "%s" "${LOA_VERSION#v}"
    return
  fi
  command -v curl >/dev/null 2>&1 || fail "curl is required to fetch the latest release."
  TAG="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" \
    | node -e 'const d = JSON.parse(require("fs").readFileSync(0,"utf8")); console.log((d.tag_name || "").replace(/^v/, ""));')"
  [ -n "$TAG" ] || fail "Could not resolve latest release tag from GitHub ($REPO)."
  printf "%s" "$TAG"
}

main() {
  check_node

  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT

  if [ -n "${LOA_TARBALL:-}" ]; then
    [ -f "$LOA_TARBALL" ] || fail "LOA_TARBALL not found: $LOA_TARBALL"
    TARBALL_PATH="$LOA_TARBALL"
    VERSION="$(node -e 'const cp = require("child_process"); const out = cp.execFileSync("tar", ["-xOf", process.argv[1], "./package.json"], {encoding:"utf8"}); console.log(JSON.parse(out).version);' "$TARBALL_PATH")"
    info "Installing LOA v$VERSION from local tarball $TARBALL_PATH"
  else
    VERSION="$(resolve_latest_version)"
    TARBALL_NAME="loa-v${VERSION}-node.tar.gz"
    BASE_URL="https://github.com/$REPO/releases/download/v${VERSION}"
    TARBALL_PATH="$TMP_DIR/$TARBALL_NAME"
    SUMS_PATH="$TMP_DIR/SHA256SUMS.txt"

    info "Downloading LOA v$VERSION from $BASE_URL..."
    curl -fsSL "$BASE_URL/$TARBALL_NAME" -o "$TARBALL_PATH"
    curl -fsSL "$BASE_URL/SHA256SUMS.txt" -o "$SUMS_PATH"

    EXPECTED_SHA="$(awk -v f="$TARBALL_NAME" '$2 == f {print $1}' "$SUMS_PATH")"
    [ -n "$EXPECTED_SHA" ] || fail "Checksum entry for $TARBALL_NAME not found in SHA256SUMS.txt."
    ACTUAL_SHA="$(sha256_file "$TARBALL_PATH")"
    [ "$EXPECTED_SHA" = "$ACTUAL_SHA" ] || fail "SHA256 mismatch! expected=$EXPECTED_SHA actual=$ACTUAL_SHA"
    info "Verified SHA256 checksum ($ACTUAL_SHA)"
  fi

  TARGET_DIR="$RELEASES_DIR/v$VERSION"
  STAGING_DIR="$RELEASES_DIR/.staging-$VERSION-$$"
  mkdir -p "$RELEASES_DIR" "$BIN_DIR"
  rm -rf "$STAGING_DIR"
  mkdir -p "$STAGING_DIR"

  tar -xzf "$TARBALL_PATH" -C "$STAGING_DIR"
  chmod +x "$STAGING_DIR/bin/loa.mjs"

  rm -rf "$TARGET_DIR"
  mv "$STAGING_DIR" "$TARGET_DIR"

  # Atomic symlink swap so running processes and MCP configs keep a stable path
  ln -sfn "$TARGET_DIR" "$CURRENT_LINK"
  ln -sfn "$CURRENT_LINK/bin/loa.mjs" "$BIN_DIR/loa"

  info "Installed LOA v$VERSION -> $BIN_DIR/loa"

  # Upgrade-safe: if daemon is already running, gracefully restart it on the new version
  if [ -f "$LOA_HOME/daemon.pid" ]; then
    info "Detected existing LOA daemon; restarting to activate v$VERSION..."
    "$BIN_DIR/loa" daemon restart >/dev/null 2>&1 || info "Note: run \`loa daemon restart\` manually if needed."
  fi

  case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *)
      info "NOTE: $BIN_DIR is not in your PATH. Add this to your ~/.zshrc or ~/.bashrc:"
      printf '  export PATH="%s:$PATH"\n' "$BIN_DIR"
      ;;
  esac

  info "Verify installation: loa --version && loa doctor"
  if [ ! -f "$LOA_HOME/config.yaml" ]; then
    info "First-time setup: run \`loa init\` then \`loa ui\`"
  fi
}

main "$@"
