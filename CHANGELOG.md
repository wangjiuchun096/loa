# Changelog

All notable changes to **LOA (Leader of AI)** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.1] - 2026-12-11

### Added
- **Multi-Language Control Panel (i18n)**:
  - Added a built-in internationalization system (`packages/daemon/ui/i18n.js`) for the Local Web Control Panel and macOS Desktop App, defaulting to **English (`en`)** with instant switching to **Simplified Chinese (`zh-CN`)** and **Traditional Chinese (`zh-TW`)**.
  - Added a topbar language selector (`#lang-select`) with `localStorage` persistence, automatic `<html lang>` / `document.title` synchronization, locale-aware number/date formatting, and zero-latency live re-rendering across all views and native dialogs.
  - Updated standalone Node SEA sidecar bundling (`scripts/build-sidecar.mjs`) to recursively embed all UI static assets automatically.

## [0.2.0] - 2026-12-10

### Added
- **Persistent Local Control Plane Daemon (`@loa-ai/daemon`)**:
  - New `loa daemon start|stop|status|restart` lifecycle commands backed by PID file (`~/.loa/daemon.pid`) and logs (`~/.loa/daemon.log`), bound strictly to loopback (`127.0.0.1:4318`).
  - macOS LaunchAgent integration via `loa daemon install-service` and `loa daemon uninstall-service` (`~/Library/LaunchAgents/ai.loa.daemon.plist`) for auto-start on login.
  - Streamable HTTP MCP endpoint (`http://127.0.0.1:4318/mcp`) enabling multi-window concurrent primary tools to share one daemon.
- **Local Web Control Panel (`loa ui`)**:
  - Zero-CDN, offline-first local web UI served directly by the daemon at `http://127.0.0.1:4318` with automatic light/dark theming.
  - Visual Overview & Official Quota Health dashboard, Subscriptions & macOS Keychain secret management, Smart Routing Simulator, Local CLI Static Switcher, SQLite Run & Usage Ledger explorer with full log viewer, and One-Click Primary Tool Sync.
- **SQLite WAL Ledger (`~/.loa/loa.db`)**:
  - Upgraded `UsageLedger` to Node.js built-in `node:sqlite` (`WAL` mode + `PRAGMA user_version` schema migrations) with zero native C++ build dependencies.
  - Automatic one-time migration of legacy `~/.loa/usage.jsonl` records on first open.
  - Added full `agent_runs` table persistence and new `loa runs` CLI command.
- **Static CLI Profile Switching (`cc-switch` style)**:
  - New `loa switch apply|restore|status` commands and `/s/<toolId>/(openai|anthropic)/*` gateway static proxy routes for `claude`, `opencode`, and `kimi`.
  - Default `gateway` mode keeps real API keys strictly inside macOS Keychain while routing interactive terminal sessions through LOA with usage logging, protocol translation, and failover.
  - Automatic timestamped backups under `~/.loa/backups/<toolId>/` and one-click restoration.
- **Multi-Primary Tool Empowerment**:
  - Extended `loa sync-primary [target] [--transport stdio|http]` to support `antigravity`, `claude-code`, `claude-desktop`, and `cursor`.
- **Direct Multimodal `web_search` Support**:
  - Extended `invoke_model` (`task_type: "web_search"`) and `config.yaml` endpoints to support direct web search endpoints and OpenAI Responses web search.
- **macOS Desktop App & Sidecar Architecture (`apps/desktop`, Tauri v2)**:
  - Native macOS Tauri v2 shell (`LOA.app` + `.dmg`) featuring a Menu Bar Tray icon, hide-to-tray on window close, Dock reopen, native Launch at Login (`tauri-plugin-autostart`), in-app GitHub Releases updater (`tauri-plugin-updater`), and one-click `Install 'loa' CLI to PATH` symlink installer.
  - Standalone Node 24 SEA Sidecar builder (`scripts/build-sidecar.mjs`) bundling the entire LOA engine and embedded Web Control Panel UI assets into a self-contained Mach-O executable (`loa-engine`) with zero Node.js prerequisite for end users.
- **Product Release & Distribution Pipeline**:
  - macOS Tauri v2 GitHub Actions release workflow (`.github/workflows/release.yml`) producing `.dmg`, updater `.app.tar.gz`/`.sig`/`latest.json` populated from `CHANGELOG.md`, plus optional unscoped personal npm package (`loa-cli`, no npm org required).
  - Automated SemVer version sync across all JS packages, `version.ts`, `tauri.conf.json`, `Cargo.toml`, and `CHANGELOG.md` (`scripts/release.mjs`).
  - New `loa update` command to detect install method (`desktop_app` / `homebrew` / `tarball` / `npm` / `source`) and check for newer versions.

### Changed
- Unified product version reporting across CLI, MCP Server, Daemon, and Web UI via a single source of truth (`@loa-ai/core` `LOA_VERSION`).
- Updated `loa doctor` to report SQLite ledger status, daemon health, macOS LaunchAgent status, and active static CLI bindings.

### Security
- Added loopback `Host` header validation and `Origin` CSRF checks on state-changing `/api/*` endpoints in `loa daemon`.
- Masked static route tokens in `/api/tools` and `loa switch status` outputs, and verified static route tokens with constant-time comparison (`crypto.timingSafeEqual`).

## [0.1.5] - 2026-12-10

### Added
- **Claude Code CLI Adapter (`ClaudeCodeAdapter`)**: Zero-pollution invocation via `--bare --no-session-persistence --settings <temp> --permission-prompts none`, isolated `CLAUDE_CONFIG_DIR`, and conflicting environment variable stripping.
- **Quota-Aware Smart Router (`subscription: "auto"`)**: Scores candidate `subscription × model` pairs using live official MiniMax & Volcengine `arkcli` quotas, reset-window urgency, protocol fit, and local reliability; added `loa route` CLI preview command.
- **Gateway Protocol Translation & Automatic Failover**: Bidirectional Anthropic ↔ OpenAI JSON & SSE stream translation (`tool_use` ↔ `tool_calls`) and automatic retry/failover on network errors or HTTP `429/500/502/503/504`.
- **Global CLI Baseline**: Added git repository baseline and PATH linking for `loa`.

## [0.1.0] - 2026-12-10

### Added
- Initial Headless MVP monorepo (`@loa-ai/core`, `@loa-ai/gateway`, `@loa-ai/runner`, `@loa-ai/mcp-server`, `@loa-ai/cli`).
- Zod-validated `~/.loa/config.yaml` schema, `env:` and macOS Keychain credential resolution, JSONL usage ledger, and official MiniMax + Volcengine `arkcli` quota queries.
- Loopback `127.0.0.1` ephemeral-token proxy gateway ensuring real API keys never enter child CLI configs or environments.
- Direct model invocation (`invoke_model`) for text and Volcengine Seedream image generation with local artifact download.
- Zero-pollution CLI adapters for `opencode` and `kimi`, plus non-destructive Antigravity Meta-MCP + Dynamic Asset Skill sync (`loa sync-primary antigravity`).
