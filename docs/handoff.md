# LOA (Leader of AI) — 阶段交接与下一阶段推进清单

> **更新日期**：2026-12-10  
> **当前里程碑**：Phase 1 Headless MVP 全部实现并完成真实环境 3 场景端到端验收  
> **核心文档**：[产品构思](../ai-hub-concept.md) · [MVP 架构设计](./mvp-architecture.md) · [README](../README.md)

---

## 1. 当前已完成状态（Phase 1 Done）

- **品牌与工程结构**：确立产品名 **`loa`**（Leader of AI），pnpm Monorepo + TypeScript (Node 24)，5 个单向无环包：
  - `@loa-ai/core`：Zod Schema、配置加载（`~/.loa/config.yaml`）、`env:` / macOS Keychain 凭证解析、JSONL 用量账本、官方配额引擎（`minimax_token_plan_api` + `volc_arkcli`）。
  - `@loa-ai/gateway`：`127.0.0.1` 一次性路由 Token 代理网关（真实 Key 隔离、目标 `model` 锁定、Anthropic/OpenAI 路径归一化、SSE 流式透传记账）+ `invoke_model` 直连执行器（文本 + 火山 Seedream 生图，支持按当前项目 `cwd` 落盘）。
  - `@loa-ai/runner`：本机 CLI 自动探测 + 零污染隔离执行器，已实测适配 `opencode v2.4.1`（`OPENCODE_CONFIG` + `--standalone --archived`）与 `kimi 2.7.1`（`KIMI_CODE_HOME` + `-m loa_target --output-format stream-json`）。
  - `@loa-ai/mcp-server`：Stdio Meta-MCP（4 原语：`list_capabilities`（支持 `include_quota`）、`get_quota_summary`、`invoke_model`、`invoke_agent`，均带标准 MCP `annotations`）+ Antigravity 非破坏式挂载（`~/.gemini/config/mcp_config.json` + `~/.gemini/config/skills/loa-assets/SKILL.md`）。
  - `@loa-ai/cli`：`loa init / doctor / assets / secret set / sync-primary / mcp / invoke-model / invoke-agent`。
- **实测验收状态**：
  - `./node_modules/.bin/tsc -b` 退出码 `0`，`./node_modules/.bin/vitest run` 11/11 通过。
  - 真实环境（Antigravity + MiniMax Token Plan + 火山引擎 Agent Plan + OpenCode + Kimi Code）3 大验收场景全部通过：官方双订阅额度查询、项目内 Seedream 生图落盘、子 CLI 零污染委托。

---

## 2. 推荐的下一步推进路线

遵循“先稳固日常高频使用体验，再上常驻服务与可视化面板”的节奏：

### 阶段 A：Phase 1.5 — 工程基线固化与核心调度能力增强（建议新会话首选）
1. **工程基线固化**
   - 初始化 Git 仓库并完成 Phase 1 首个里程碑提交；全局链接 `loa` 命令（任意目录直接运行 `loa doctor` / `loa assets`）。
2. **扩展本机高价值适配器**
   - 新增 `ClaudeCodeAdapter`（本机已有 `claude`，通过 `ANTHROPIC_BASE_URL` + `ANTHROPIC_API_KEY` 一次性 Token 零污染调度）；按需补齐多模态直连能力（如联网搜索 / 视频生成）。
3. **配额感知智能选路（`subscription: "auto"`）**
   - 基于能力标签 + 官方剩余配额比例 + 重置周期紧迫度自动推荐/选择最优 `subscription × model`，减少用户手动指定成本。
4. **网关轻量跨协议转换 + Failover**
   - 在 `@loa-ai/gateway` 补齐 OpenAI ↔ Anthropic 互转扩展点，为后续接入单协议订阅（如纯 OpenAI / 纯 Anthropic / Gemini）铺平道路。

### 阶段 B：Phase 2 — 常驻控制面与本地管理界面
1. **常驻本地 Daemon（`loa daemon`）+ SQLite 账本**
   - 支持 Streamable HTTP MCP 入口、统一管理多窗口并发调用、保存完整运行历史与耗时/Token 统计。
2. **本地 Web 控制面板（后续可按需封装 Tauri 菜单栏）**
   - 订阅与 Keychain 凭证管理、模型目录编辑、实时官方配额看板、子 Agent 运行记录与改动文件回看、一键挂载/切换主工具。
3. **类 `cc-switch` 的静态切换与跨工具同步**
   - 在 `ToolAdapter` 上扩展可选的静态 Profile 切换与 MCP/Skills 同步，兼顾直接打开子 CLI 使用的场景。

---

## 3. 新会话启动提示（直接复制使用）

> `@docs/handoff.md` 我们继续推进 `loa`。请先帮我确认并执行 **阶段 A（Phase 1.5）**，或者我们直接先做 `[你最想优先做的 1-2 项]`。
