# LOA (Leader of AI) — 阶段交接与演进状态

> **更新日期**：2026-12-10  
> **当前版本**：`v0.2.0`（Phase 2 常驻控制面 + SQLite WAL + 本地 Web UI + 静态 Profile 切换 + 产品交付流水线全部完成）  
> **核心文档**：[产品构思](../ai-hub-concept.md) · [MVP 架构设计](./mvp-architecture.md) · [发布与分发规范](./release-and-distribution.md) · [CHANGELOG](../CHANGELOG.md)

---

## 1. 已完成里程碑

### Phase 1 (`v0.1.0`) — Headless MVP（Done）
- 5 包单向无环 Monorepo、`~/.loa/config.yaml` Zod 校验、Env / macOS Keychain 凭证、官方双订阅实时配额引擎（MiniMax + 火山 `arkcli`）、`127.0.0.1` 一次性 Token 代理网关、Seedream 生图落盘、`opencode` & `kimi` 零污染执行、Antigravity Meta-MCP + Dynamic Skill 挂载。

### Phase 1.5 (`v0.1.5`) — 核心调度能力增强（Done）
- `ClaudeCodeAdapter` 零污染适配、配额感知智能选路（`subscription: "auto"` + `loa route`）、网关双向 Anthropic ↔ OpenAI 跨协议转换（JSON & SSE）与 `429/5xx` 自动 Failover。

### Phase 2 (`v0.2.0`) — 常驻控制面、本地 Web UI、静态切换与产品交付体系（Done）
1. **SQLite WAL 账本（`@loa-ai/core`）**：基于 Node.js 内置 `node:sqlite`（零 C++ 编译），自动迁移旧 `usage.jsonl`，通过 `PRAGMA user_version` 支持未来平滑升级，新增 `agent_runs` 全量运行记录与 `loa runs` 命令。
2. **常驻本地 Daemon（`@loa-ai/daemon`）**：统一挂载 `/r/*`（一次性代理）、`/s/*`（静态代理）、`/mcp`（Streamable HTTP MCP）、`/api/*`（带 Host/Origin CSRF 防护的 REST API）与 `/`（离线本地 Web 控制面板），支持 `loa daemon start|stop|restart|status` 与 macOS LaunchAgent（`install-service` / `uninstall-service`）。
3. **本地 Web 控制面板（`loa ui`）**：离线零 CDN、自动明暗主题适配，支持配额健康看板、订阅/模型与 Keychain 密钥管理、智能路由模拟器、本机 CLI 静态切换与还原、SQLite 运行日志回看、多主工具一键挂载与版本更新检查。
4. **类 `cc-switch` 静态切换与多主工具挂载**：支持 `claude` / `opencode` / `kimi` 静态 Profile 切换（默认 `gateway` 模式不落盘真实 Key，含自动时间戳备份与一键还原）；`loa sync-primary` 支持 `antigravity` / `claude-code` / `claude-desktop` / `cursor`（`stdio` 与 `http` 双传输）。
5. **多模态扩展**：`invoke_model` 新增 `web_search` 直连能力。
6. **macOS 桌面端（Tauri v2）与完整交付体系**：
   - `apps/desktop`：Tauri v2 原生 macOS 壳（顶部菜单栏托盘、关窗缩回托盘、Dock 重开、Launch at Login、`tauri-plugin-updater` 自动更新、一键软链内置 `loa` CLI 至 `~/.local/bin/loa`），已生成 `.icns` 与多尺寸图标。
   - `scripts/build-sidecar.mjs`：Node 24 SEA 单文件原生二进制构建器（内嵌 Web UI 静态资源，已实测产出 115.6 MB `loa-engine-aarch64-apple-darwin` 并独立运行通过，终端用户零 Node.js 依赖）。
   - `scripts/release.mjs` + `.github/workflows/release.yml` + `CHANGELOG.md` + `loa update`：一键同步全部 JS/TS/Tauri/Cargo 版本号，推送 `v*.*.*` Tag 自动产出 `.dmg` + `latest.json`（及可选无作用域个人 npm 包 `loa-cli`）。

---

## 2. 下一阶段（Phase 3 展望）
1. **ACP 双向流式交互**：接入 `opencode acp` / Claude 流式事件，在主工具和 Web UI 中实时展示长任务进度与权限审批。
2. **跨工具 MCP / Skills 双向同步面板**：在 Web UI 中集中管理并在 Antigravity / Claude Code / Cursor 间一键同步第三方 MCP Servers 与 Skills。
3. **可选 macOS 菜单栏轻量壳**：基于 Tauri / SwiftUI 提供状态栏快捷菜单（配额摘要 + 快速切换 + 一键打开 `http://127.0.0.1:4318`），复用现有 Daemon 零重复造轮子。
