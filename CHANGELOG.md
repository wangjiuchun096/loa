# Changelog

All notable changes to **LOA (Leader of AI)** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2026-12-11

### Added
- **cc-switch Style Local Tools Hub & Expanded CLI Support**:
  - Added full detection, isolated invocation, safe multi-file backup/restore, and one-click provider switching for **Codex CLI** (`~/.codex/config.toml` + `auth.json`) and **Gemini CLI** (`~/.gemini/.env` + `settings.json`), alongside Claude Code, OpenCode, and Kimi Code.
  - Redesigned the **Local Tools** view with top tool tabs, global `Secure Local Proxy` / `Direct Upstream` mode toggle, masked **Active Config Preview** dialog (`GET /api/tools/:id/config-preview`), and zero-modal one-click provider cards with inline model selection.
- **Expanded Model Provider Templates, Connectivity Testing & Model Discovery**:
  - Added quick templates for DeepSeek, 智谱 GLM, 阿里百炼 (Qwen), Kimi (Moonshot), OpenRouter, and 硅基流动 (SiliconFlow).
  - Added one-click endpoint connectivity/latency probing (`POST /api/subscriptions/:id/test`) and remote `/v1/models` fetching (`POST /api/providers/fetch-models`) with searchable model chips inside the provider dialog.
- **Desktop Sidebar "Open in Browser" & Settings Onboarding Switch**:
  - Added a Tauri `open_external_url` command and a desktop-only **Open in Browser** button at the bottom of the sidebar, moving background service status cleanly into **Settings → Service & Updates**.
  - Added persistent Quick Start Guide visibility control in **Settings → General** (with floating toast guidance when dismissed).

### Changed
- **Unified Naming & Brand Icon**: Renamed "AI Plans / Plans & Quotas" to **Model Providers** (`模型供应商`) across `en`, `zh-CN`, and `zh-TW` (preserving full `config.yaml` backward compatibility); aligned the sidebar brand mark and `/favicon.svg` with the macOS app icon.
- **Full-Width Fluid Web Layout & Floating Toast Notifications**: Removed the `1240px` main-content cap so wide browser viewports fill cleanly without right-side whitespace; replaced the inline `#toast-banner` with a fixed top-right floating toast stack for zero layout shift.
- **Reordered Navigation & Quick Start Guide**: Aligned both sidebar order and 3-step Quick Start Guide to `1. Model Providers → 2. Local Tools → 3. Primary Tools`.

### Fixed
- **Software Update Check Accuracy & Unsigned Fallback**: Removed the misleading npm `loa-cli` fallback for desktop/source installs in `checkForUpdates()` so GitHub Releases (`wangjiuchun096/loa`) is checked accurately; added graceful fallback from unsigned Tauri updater (`pubkey: ""` / missing `latest.json`) to GitHub Releases with an interactive Update Available dialog and browser download link.
- **Run Log Viewer & Test Ledger Isolation**: Upgraded `GET /api/runs/:runId/log` and the Task Output Log modal to display structured run metadata, one-click copy, and SQLite summary fallback whenever disk log files are absent; fixed `runner.test.ts` to always pass an isolated temporary ledger so unit tests no longer pollute `~/.loa/loa.db`.

## [0.3.1] - 2026-12-11

### Added
- **Primary Tool Disconnect & Lifecycle Management**: Added `unsyncPrimaryTool` and `POST /api/primary-tools/unsync` to cleanly detach LOA MCP/skill integrations from primary tools (Antigravity, Cursor, Claude Code, Claude Desktop).
- **Localized macOS Menu Bar Tray**: Added template tray icon (`tray-icon.png`), left-click window activation, and live tray menu/tooltip localization synced with UI language (`set_tray_locale`).
- **Standardized Development, Testing & Release Workflow**:
  - Added isolated local dev server (`pnpm run dev` on port `4319`, without touching `~/.loa/daemon.pid`) and one-command local macOS app installer (`pnpm run desktop:install`).
  - Added repository-level development, SemVer versioning, changelog, and release guidelines in `AGENTS.md`.

### Changed
- **Refined Control Panel UX & Custom Selects**: Upgraded UI controls with custom styled select dropdowns, improved form ergonomics, and cleaner default initialization (empty default subscription plans instead of pre-populated placeholders).
- **GitHub Repository & CI Pipeline**: Pointed updater endpoints, installer scripts, and Homebrew formula generator to `wangjiuchun096/loa`; updated GitHub Actions Intel macOS runner from retired `macos-13` to `macos-15-intel`; expanded `scripts/release.mjs` to sync `packages/daemon/ui/index.html` and `Cargo.lock`.

## [0.3.0] - 2026-12-11

### Added
- **User-Centric Control Panel Redesign (`v0.3.0`)**:
  - Reorganized navigation around user workflows into 5 primary views (**Home**, **Plans & Quotas**, **Primary Tools**, **CLI Tools**, **Activity**) plus a secondary **Tools & System** group (**Routing Test**, **Settings**), cleanly separating Primary IDE/App integration from local CLI tools.
  - Added an adaptive **3-Step Quick Start** onboarding card on Home (key setup, primary tool connection, local CLI verification) that automatically collapses once setup is complete.
  - Added live primary tool connection detection (`GET /api/primary-tools` and enriched `GET /api/overview`) powering visual 2×2 client cards for Antigravity, Cursor, Claude Code, and Claude Desktop.
  - Upgraded **Plans & Quotas** into a unified view combining live quota bars, Keychain key management, quick provider templates (MiniMax Token Plan, Volcengine Agent Plan, OpenAI/Anthropic Compatible), embedded API key saving, and a visual model list editor with optional JSON toggle.
  - Added browser/system language auto-detection (`zh-CN`, `zh-TW`, `en`) on first visit with persistent manual selection, plus plain-language copy and friendly error summaries with collapsible technical details.

### Fixed
- Eliminated browser console errors: added vector `/favicon.svg` (with `/favicon.ico` fallback), escaped HTML5 `pattern` attributes for Unicode `/v` regex compatibility, and returned `200` simulation results from `GET /api/route` when no eligible route exists.
- Fixed mobile/narrow viewport horizontal overflow (`<= 820px`), long binary path overflow in tool cards, multi-line badge/button wrapping, modal error visibility inside native `<dialog>` top-layer, accidental plan overwrite/deletion (added confirmation dialog and preserved extra endpoint fields), and static switch modal state handling.
- Clamped `limit` query parameters safely on `/api/runs` and `/api/usage`.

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
