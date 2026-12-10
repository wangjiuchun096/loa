# 本地 AI 订阅与工具统一调度中心（产品构思文档）

> **状态**：构思与架构梳理阶段（Draft v0.1）  
> **日期**：2026-12-10  
> **核心目标**：盘活用户已购买的各类 AI 订阅、API Key 与本机已安装的 AI 工具，在不强迫更换最顺手主工具的前提下，实现“一个主入口，动态组合并调度全机 AI 资产”。

---

## 1. 背景与核心痛点

### 1.1 现状痛点
随着 AI 编程与多模态工具的爆发，重度用户通常同时持有：
- **多份付费订阅与 API 凭证**：如 Claude Pro/Max、ChatGPT Plus/Pro、Google/Antigravity、火山引擎 Agent Plan（含文/图/视/搜索全模态）、各类 Coding Plan 或中转 API Key。
- **多个本机 AI 工具**：如 Antigravity 桌面端、`agy` CLI、Claude Code、Claude Desktop、Codex CLI、Gemini CLI、Cursor、OpenCode 等。

实际使用中存在三大痛点：
1. **入口割裂，订阅吃灰**：想用某个订阅或模型时，必须切到对应的专属客户端或重新配置环境变量，导致很多已付费套餐利用率极低，难以物有所值。
2. **“新造统一外壳”体验不佳**：市面上以 T3 Code 为代表的聚合控制面板，试图用一套全新 UI 替代原有工具。但用户对主力工具的交互、Agent Loop、编辑器融合、Skill 生态极为挑剔，强迫迁移到第三方新壳往往适得其反。
3. **现有开源工具存在断点**：
   - `cc-switch`、`Magpie`、`CLIProxyAPI`、`Quotio` 解决了**订阅聚合**与**全局静态切换**，但没有把“本机资产与组合能力”直接赋能给主 Agent；
   - `PAL MCP`、`ai-cli-mcp` 等解决了**主工具调子 CLI**，但它们不懂订阅池、不感知配额余量，也无法按次动态注入“工具 × 订阅 × 模型”的临时组合。

---

## 2. 产品定位与核心原则

### 2.1 一句话定位
**不做新的聊天/编码 UI 外壳，而是打造一个「本地 AI 资产控制面（Control Plane）+ 面向任意主工具的统一调度赋能层（Meta-MCP & Dynamic Skill）」。**

### 2.2 核心设计原则
1. **主工具用户自选**：用户指定自己最顺手的工具（如 Antigravity）作为唯一主入口，本产品退居后台为其赋能。
2. **按次动态装配、零配置污染**：主工具下发任务时，可按单次任务动态指定 `工具 × 订阅 × 模型` 组合，通过进程级隔离或一次性本地路由 Token 生效，**不破坏各工具原本的全局配置**。
3. **区分“模型直连”与“Agent 委托”**：轻量多模态/单次推理任务直连模型接口，避免拉起整套编码 Agent 造成延迟与额外 Token 浪费；复杂工程任务才委托给具体 CLI Agent 执行。
4. **复用开源生态，不重复造轮子**：优先基于或对接现有成熟的开源协议网关与配置切换方案，将研发精力集中在“资产统一抽象”与“第 3 层动态调度赋能”上。

---

## 3. 三层核心架构构思

```mermaid
flowchart TD
    User["用户（自然语言指令）"] --> Primary["第 3 层：用户指定的主工具（如 Antigravity）"]

    subgraph L3["Layer 3: 主工具赋能与统一调度层"]
        Primary <-->|"MCP 调用 + 动态 Skill 感知"| MetaMCP["Unified Meta-MCP Server"]
        MetaMCP --> ModelExec["invoke_model（模型/多模态直连）"]
        MetaMCP --> AgentExec["invoke_agent（子工具按次动态委托）"]
        MetaMCP --> AssetQuery["list_assets / get_quota（资产与余额感知）"]
    end

    subgraph L2["Layer 2: 本机工具资产与组合层"]
        Registry["本机工具发现与目录（CLI / GUI）"]
        Switcher["静态配置切换 & MCP/Skill 同步（类 cc-switch）"]
        Injector["进程级动态注入器（临时 Env / 一次性路由 Token）"]
    end

    subgraph L1["Layer 1: 订阅与凭证管理层"]
        Creds["凭证库（订阅 OAuth / Coding Plan / API Key）"]
        Catalog["统一模型目录 & 能力标签（文/码/图/视/搜）"]
        Quota["用量与配额监控（API 精确查询 + 本地计数）"]
        Gateway["本地协议转换网关（Anthropic / OpenAI / Gemini）"]
    end

    ModelExec --> Gateway
    AgentExec --> Injector
    Injector --> Registry
    Injector --> Gateway
    AssetQuery --> Registry
    AssetQuery --> Catalog
    AssetQuery --> Quota
    Switcher --> Registry
    Gateway --> Creds
    Gateway --> Quota
```

### 3.1 Layer 1：订阅与凭证管理层（Subscription & Credential Hub）
负责管好用户花钱买的所有“算力与额度”：
- **纳管类型**：
  - 标准 API Key（OpenAI、Anthropic、Google、DeepSeek、OpenRouter 等）
  - 综合套餐 / Coding & Agent Plan（如火山引擎 Agent Plan、GLM/Kimi Coding Plan 等）
  - 官方消费级订阅登录态（Claude Pro/Max、ChatGPT Plus/Pro、Antigravity 等）
- **核心能力**：
  - 凭证加密存储（系统 Keychain）与连通性健康检查
  - **模型清单与能力标注**：自动拉取或配置每个订阅下可用模型，并标注模态与特长（`text` / `coding` / `image_gen` / `video_gen` / `web_search`）
  - **用量与配额看板**：支持官方余额 API 精确拉取 + 本地网关代理流量统计估算，记录重置周期（如每月 1 日 / 5 小时滚动窗口）
  - **本地协议转换网关**：统一抹平 Anthropic Messages / OpenAI Chat & Responses / Gemini / 火山方舟等协议差异，支持多账号轮询与 Failover

### 3.2 Layer 2：本机工具资产与组合层（Local Tool Registry & Switcher）
负责管好本机安装的各类 AI 工具，并支持“静态切换 + 动态装配”：
- **自动扫描与分类**：
  - **可无头调度的 CLI 工具**：`claude`（Claude Code）、`agy`（Antigravity CLI）、`codex`、`gemini`、`opencode` 等（支持作为第 3 层被调度的执行器）
  - **桌面 GUI 工具**：Antigravity 桌面端、Claude Desktop、Cursor 等（主要作为第 3 层的**主工具入口**，或在 Layer 2 进行配置、账号与 MCP 同步）
- **静态组合管理（类 `cc-switch`）**：
  - 可视化将某个订阅/本地网关路由绑定到某个本机工具，一键切换预设 Profile
  - 跨工具统一管理与同步 MCP Servers、Skills、Prompts
- **进程级动态注入（关键差异化）**：
  - 当第 3 层按次调度某个 CLI 工具时，动态生成一个指向本地网关的**一次性上下文路由 Token**（编码了本次指定的 `subscription + model`），通过子进程环境变量（如 `ANTHROPIC_BASE_URL`、`ANTHROPIC_API_KEY` 等）注入并拉起子工具，任务结束即销毁，**不修改用户磁盘上的工具全局配置**。

### 3.3 Layer 3：主工具统一入口与跨工具调度层（Primary Tool Empowerment）
负责把 Layer 1 + Layer 2 的所有能力“无缝长到用户最爱的主工具身上”：
- **一键设定主工具**：
  - 用户在控制面板选定主工具（例如 Antigravity）后，系统自动将 **Unified Meta-MCP Server** 注册到该主工具，并生成/同步一份动态的 **Asset Skill**（告知主工具当前有哪些可用订阅、模型、工具及配额概况）。
- **暴露给主工具的核心原语**：
  1. `list_capabilities` / `get_quota_summary`：查询本机可用的工具、订阅、模型列表及剩余额度，供主工具做任务规划或自动选路。
  2. `invoke_model(subscription, model, task_type, input, ...)`：轻量直连指定订阅的指定模型，适合生图、生视频、联网搜索、跨模型二审等无需启动完整编码 Agent 的任务。
  3. `invoke_agent(tool, subscription, model, prompt, cwd, ...)`：按次动态装配并拉起本机指定 CLI Agent（如 Claude Code、Codex）执行复杂任务，返回执行摘要、改动文件与日志。

### 3.4 典型场景示例
以用户在 Antigravity 中下达指令为例：

| 用户意图 | 实际最优路由方式 | 底层执行过程 |
|---|---|---|
| “用 Agent Plan 的 `doubao-seedream-5.0-pro` 帮我生成一张产品首页配图” | **Model 直连** (`invoke_model`) | 主工具通过 Meta-MCP 直接调用 Layer 1 网关 → 火山 Agent Plan 图像接口生成图片并落盘返回，速度快、无多余编排开销。 |
| “用 Claude Code + Agent Plan（`doubao-seed` 编程模型 + `doubao-seedream-5.0-pro`）帮我重构这个前端页面并顺手生成配图” | **Agent 委托** (`invoke_agent`) | Layer 2 生成一次性路由 Token（绑定 Agent Plan）→ 临时注入环境变量拉起本机 `claude` CLI → Claude Code 在目标目录完成重构与生图 → 将结果回传给 Antigravity。 |
| “我哪个套餐快过期还有额度？挑一个帮我做一次全量代码 Review” | **配额感知路由** | 主工具先调 `get_quota_summary` 发现某套餐月底清零且余量充足 → 自动选定该订阅 + 合适工具发起 Review。 |

---

## 4. 基于现有开源生态的复用策略

不需要从零重复造轮子，可重点调研与借鉴以下开源项目：

| 层次 | 可复用/参考的开源项目 | 核心可借鉴点 |
|---|---|---|
| **Layer 1（订阅代理与协议转换）** | **Magpie** (`yetone/magpie`)<br>**CLIProxyAPI** | 本地协议转换网关（OpenAI/Anthropic/Gemini 互转）、多订阅/Coding Plan 接入、配额 Failover、Token 统计与本地脱敏。 |
| **Layer 2（本机工具配置切换）** | **cc-switch** (`farion1231/cc-switch`) | 本机多 AI CLI 工具的配置路径发现、多账号快照切换、MCP/Skills/Prompts 跨工具同步。 |
| **Layer 3（主工具调子工具协议）** | **PAL MCP**（原 Zen MCP）<br>**ai-cli-mcp** / **all-agents-mcp**<br>**ACP**（Agent Client Protocol） | `clink` 子进程 CLI 桥接模式、stdio/无头模式调用规范、基于 ACP 的双向流式交互与权限确认透传。 |

### 可选的 3 条落地技术路径（待选型）
- **方案 A（轻量编排胶水层，最快出 MVP）**：不自己维护复杂的协议转换，底层直接对接 `Magpie` 或 `CLIProxyAPI` 作为网关，自研专注做 **资产目录 + 进程级动态注入 + Meta-MCP & Skill 引擎**。
- **方案 B（基于成熟开源项目二开/Fork）**：以 `Magpie`（已有本地网关 + 订阅管理 + 工具配置）或 `cc-switch`（已有 Tauri 桌面面板 + 工具切换）为底座，向上扩展 Layer 3 的动态路由与 Meta-MCP 能力。
- **方案 C（独立轻量内核 + 插件化适配器）**：自研极简本地 Daemon（Go / Rust / TypeScript）统一三层数据模型，将各家 Provider 协议转换和各 CLI 工具适配器做成插件，长期可控性最强。

---

## 5. 关键风险与工程边界（提前避坑）

1. **GUI 工具 vs CLI 工具的调度边界**
   - `claude`、`agy`、`codex`、`gemini` 等 CLI 工具天然适合被第 3 层无头调度；
   - `Claude Desktop` 等纯 GUI 桌面端缺少官方无头调用接口，强行做 GUI 自动化极不稳定。应明确划分：**GUI 工具负责 Layer 2 配置同步与作为 Layer 3 主入口，CLI 工具负责作为 Layer 3 被调度的执行器**。
2. **订阅风控与合规红线（ToS 风险）**
   - 海外厂商对“提取消费级订阅 OAuth Token 做第三方中转转发”风控趋严。
   - **安全原则**：官方开放 API / 明确提供 API Key 的套餐（如火山 Agent Plan、各家 Coding Plan）走本地协议网关；消费级官号优先通过**直接拉起未修改的官方 CLI 子进程**来使用其原生登录态，降低封号风险。
3. **配额追踪的精度预期管理**
   - 有官方账单/余额 API 的平台提供精确数据；无公开接口的海外月费订阅（如滚动时间窗限流）采用“本地代理请求计数 + 规则估算”，并在 UI 上明确标注“估算值”。
4. **子 Agent 的权限与安全控制**
   - 主工具拉起子 CLI 执行写文件或命令操作时，需控制工作目录范围（`cwd` 约束）、超时时间、最大步数，必要时将权限确认透传回主工具或人工审批。

---

## 6. 分阶段演进路线（建议 Roadmap）

### Phase 0：调研与技术选型
- 深入评估 `Magpie` 与 `cc-switch` 的源码结构与 License（确认是“对接集成”还是“直接二开”）。
- 梳理个人高频使用的“主工具 + 子工具 + 订阅套餐”最小验证矩阵。

### Phase 1：MVP 最小闭环（无 GUI，先跑通核心价值）
- 用配置文件管理 2–3 个订阅（如火山 Agent Plan + 1 个官方订阅/API）和 2 个本机 CLI（如 `claude`、`agy`）。
- 实现核心 **Meta-MCP Server**（含 `list_capabilities`、`invoke_model`、`invoke_agent`）及进程级临时环境变量注入。
- 挂载到首选主工具（**Antigravity**），端到端跑通两个标志性用例：
  1. 在 Antigravity 中一句话直连 Agent Plan 的 `doubao-seedream-5.0-pro` 生图；
  2. 在 Antigravity 中一句话按次指定 `Claude Code + Agent Plan` 执行编码子任务，且不污染 Claude Code 全局配置。

### Phase 2：控制面板与 Layer 1/2 完善
- 提供本地 Web UI 或桌面菜单栏应用（如 Tauri / SwiftUI），可视化管理订阅、模型、本机工具与用量看板。
- 补齐类 `cc-switch` 的静态切换与跨工具 MCP/Skill 同步能力。
- 接入多账号轮询与 Failover。

### Phase 3：智能调度与生态扩展
- **配额感知与成本路由**：根据剩余额度、到期时间、任务类型自动推荐或切换最优组合。
- **多主工具一键切换**：一键将赋能层挂载到 Antigravity / Claude Code / Cursor / Claude Desktop 等任意主工具。
- **探索 ACP 接入**：支持子 Agent 的流式进度展示与中途交互确认。

---

## 7. 下一步待定决策（换位置后可直接从这里继续）

1. **开源路线选择**：更倾向于方案 A（对接现有 `Magpie` / `CLIProxyAPI`，专注做 Layer 3 调度层）、方案 B（直接 Fork `Magpie` 或 `cc-switch` 往上加功能），还是方案 C（独立自研内核）？
2. **首批验证矩阵**：MVP 阶段你最想先打通哪 **1 个主工具**、哪 **2–3 个订阅/套餐**、以及哪 **2–3 个本机子工具**？
3. **技术栈偏好**：你自己最顺手的开发语言/框架是什么？（如 TypeScript/Node、Go、Rust + Tauri、Python 等，会影响底座选择）
4. **目标定位**：先做给自己高效使用的极客开源工具，还是从一开始就按面向大众的跨平台桌面产品来设计？
