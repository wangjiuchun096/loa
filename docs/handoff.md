# LOA (Leader of AI) — 阶段交接与下一阶段推进清单

> **更新日期**：2026-12-10  
> **当前里程碑**：Phase 1.5（工程基线固化 + ClaudeCodeAdapter + 配额感知智能选路 + 网关跨协议互转与 Failover）全部完成并实测验收  
> **核心文档**：[产品构思](../ai-hub-concept.md) · [MVP 架构设计](./mvp-architecture.md) · [README](../README.md)

---

## 1. 当前已完成状态

### Phase 1（Headless MVP — Done）
- **工程结构**：pnpm Monorepo + TypeScript (Node 24)，5 个单向无环包（`@loa-ai/core` / `@loa-ai/gateway` / `@loa-ai/runner` / `@loa-ai/mcp-server` / `@loa-ai/cli`）。
- **核心能力**：`~/.loa/config.yaml` Zod 校验、`env:` / macOS Keychain 凭证解析、JSONL 用量账本、官方双订阅实时配额引擎（`minimax_token_plan_api` + `volc_arkcli`）、`127.0.0.1` 一次性 Token 代理网关、Seedream 生图落盘、`opencode v2.4.1` & `kimi 2.7.1` 零污染隔离执行、Antigravity 非破坏式 Meta-MCP + Dynamic Skill 挂载。

### Phase 1.5（工程基线固化与核心调度能力增强 — Done）
1. **工程基线固化**：
   - 初始化 Git 仓库（`main` 分支）并完成 Phase 1 与 Phase 1.5 里程碑提交。
   - 全局链接 `loa` 命令至 `$(dirname $(which node))/loa`，任意目录可直接执行 `loa doctor / assets / route / sync-primary`。
2. **高价值适配器扩展（`ClaudeCodeAdapter`）**：
   - 新增 `@loa-ai/runner` `ClaudeCodeAdapter`（适配本机 `claude 2.1.323`）：采用 `--bare --no-session-persistence --settings <temp> --permission-prompts none` + 隔离 `CLAUDE_CONFIG_DIR` + `ANTHROPIC_BASE_URL` / `ANTHROPIC_API_KEY` 一次性路由 Token，并主动剥离全局冲突环境变量（`unsetEnv`），实现零污染调用。
   - `findExecutable` 自动纳入 `path.dirname(process.execPath)`，确保 GUI 主工具拉起 MCP 时稳定发现 nvm 路径下的 CLI。
3. **配额感知智能选路（`subscription: "auto"`）**：
   - 在 `@loa-ai/core` 新增 `router.ts`（`normalizeQuotaHealth` + `selectOptimalRoute`）：解析 MiniMax（`current_interval_remaining_percent` / `current_weekly_remaining_percent` / `remains_time`）与火山引擎 `arkcli`（`5h` / `weekly` / `monthly` 剩余比例与 `reset_at`）官方实时配额，综合剩余余量、窗口重置紧迫度（避免短周期余量浪费）、协议直连匹配度与本地历史健康度打分排序。
   - 接入 `invokeModelDirect`、`invokeAgent`、Meta-MCP 工具（`invoke_model` / `invoke_agent` 均支持 `subscription: "auto"`）与新增 CLI 预览命令 `loa route`。
4. **网关轻量跨协议转换 + Failover**：
   - 在 `@loa-ai/gateway` 新增 `ProtocolTranslatorRegistry` 及内置双向转换器（`AnthropicToOpenAiTranslator` 与 `OpenAiToAnthropicTranslator`），支持非流式 JSON 与 SSE 流式（含 `tool_use` ↔ `tool_calls`）及精确 Token 统计。
   - `LocalGatewayServer` 与 `invokeModelDirect` 均支持基于路由候选列表的自动 Failover（遇网络错误或 HTTP `429/500/502/503/504` 在响应提交前无缝切换备用订阅并记录账本）。
- **实测验收状态**：
  - `./node_modules/.bin/tsc -b` 退出码 `0`，`./node_modules/.bin/vitest run` **16/16 全部通过**。
  - 真实环境验证：`loa doctor` 全绿（MiniMax + Volc + `opencode` / `kimi` / `claude` + Antigravity）、`loa route --capability coding --tool claude` 正确命中高紧迫度 5h 窗口的 MiniMax 并挂载火山作为 Failover 备选、`loa invoke-agent --tool claude -s auto` 实测返回 `PONG` 且 `/tmp/loa-run-*` 自动清理完毕、`loa sync-primary antigravity` 同步更新 Skill。

---

## 2. 推荐的下一步推进路线

### 阶段 B：Phase 2 — 常驻控制面与本地管理界面（建议新会话首选）
1. **常驻本地 Daemon（`loa daemon`）+ SQLite 账本**
   - 将内嵌 `@loa-ai/gateway` 挂载至固定本机端口，提供 Streamable HTTP MCP 入口与统一 HTTP API；用 SQLite（WAL）升级 JSONL 账本，保存完整运行历史、Failover 事件、耗时与 Token 统计，支持多主工具窗口并发复用。
2. **本地 Web 控制面板（后续可按需封装 Tauri 菜单栏）**
   - 订阅与 Keychain 凭证管理、模型目录编辑、实时官方配额看板与路由评分预览、子 Agent 运行记录与改动文件回看、一键挂载/切换主工具。
3. **类 `cc-switch` 的静态切换与跨工具同步**
   - 在 `ToolAdapter` 上扩展可选的 `applyStaticProfile()` 与 MCP/Skills 跨工具同步，兼顾直接打开 `claude` / `opencode` / `kimi` 交互使用的场景。
4. **按需扩展更多直连多模态能力**
   - 在 `invoke_model` 中按实际使用需求补齐联网搜索（`web_search`）或视频生成（`video_gen`）直连适配器。

---

## 3. 新会话启动提示（直接复制使用）

> `@docs/handoff.md` 我们继续推进 `loa` 的 **Phase 2**，先从 `[常驻 Daemon + SQLite 账本 / 本地 Web 控制面板 / 静态 Profile 切换]` 开始。
