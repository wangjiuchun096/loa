# LOA (Leader of AI) — Phase 1 MVP 架构与接口设计文档

> **版本**：v0.1（Phase 1 MVP 评审稿）  
> **日期**：2026-12-10  
> **关联构思**：[ai-hub-concept.md](../ai-hub-concept.md)  
> **定位**：个人先用、稳扎稳打、面向长期演进的「本地 AI 资产控制面 + 主工具统一赋能层」

---

## 1. 架构决策与本机探针结论

### 1.1 核心架构路线：方案 C（独立轻量内核 + 插件化适配器）

经过对目标生态和长期演进诉求的综合评估，决定采用 **方案 C（自研独立轻量内核 + 插件化适配器）**，而非强绑定或 Fork 第三方项目：

1. **为什么不选方案 B（Fork `Magpie` / `cc-switch`）**：
   - `Magpie` 与 `cc-switch` 的核心抽象分别是“代理网关”和“桌面配置切换器”，均未围绕 Layer 3（主工具赋能、按次动态装配、模型与 Agent 双模态统一调度）设计领域模型。Fork 会导致长期与上游架构冲突、升级成本极高。
2. **为什么不选强依赖外部网关的方案 A**：
   - 强依赖外部第三方守护进程会引入双配置源、双生命周期、多模态扩展受限（如 Seedream 生图落盘）以及一次性路由 Token 难以精确绑定调用上下文等问题。
   - **兼容策略**：在 Layer 1 保留标准的 `UpstreamProvider` 抽象，未来用户若已运行 `Magpie` / `CLIProxyAPI` / `LiteLLM`，可将其作为普通上游 Provider 无缝接入，而非被其绑死。
3. **为什么方案 C 在 Phase 1 反而最轻快**：
   - 首批两个订阅（**MiniMax Token Plan**、**火山引擎 Agent Plan**）均原生提供 **OpenAI-compatible** 与 **Anthropic-compatible** 接口，Phase 1 网关只需做好**一次性 Token 鉴权、透明流式代理、用量记账与多模态直连**，无需一开始就编写庞杂的多协议互转引擎；同时在网关内预留 `ProtocolTranslator` 扩展点，后续接入单协议模型时平滑演进。

### 1.2 技术栈选型：TypeScript + Node.js (v24) + pnpm Monorepo

| 维度 | 选型 | 选型理由 |
|---|---|---|
| 语言与运行时 | **TypeScript 5.x + Node.js 24 LTS**（本机已安装 `v24.16.0`） | 官方 `@modelcontextprotocol/sdk` 一等生态；你最熟悉 TS/Node，长期可读可维护；原生 `fetch`、ESM、低内存开销，完全满足本地控制面并发需求。 |
| 工程组织 | **pnpm Workspace Monorepo**（本机已安装 `pnpm 12.23.0`） | 清晰隔离三层内核与外围接入层，Phase 2 引入本地 Web UI / Tauri 时可直接共享核心 Zod Schema 与类型定义，零契约漂移。 |
| 校验与配置 | **Zod + YAML (`~/.ai-hub/config.yaml`)** | 强类型配置校验 + 清晰报错提示，所有 MCP 入参/出参与配置文件共用同一套 Schema。 |
| 凭证安全 | **Env 引用 + macOS Keychain（`security` CLI 封装）** | 配置文件绝不落盘明文 API Key；Phase 1 支持 `env:VAR_NAME` 与 `keychain:<service>` 两种解析器。 |
| 用量存储 | **本地 JSONL / SQLite（WAL）** | Phase 1 采用轻量追加日志 / SQLite 记录每次调用耗时、Token 与状态，支持多主工具窗口并发安全写入。 |

### 1.3 本机环境探针结果（2026-12-10 实测）

| 组件 | 探测状态 | 关键发现与设计输入 |
|---|---|---|
| **Antigravity**（主工具） | 已安装（`Antigravity.app` + `agy`） | 原生支持 `~/.gemini/config/mcp_config.json`（MCP 配置）与 `~/.gemini/config/skills/<name>/SKILL.md`（渐进式披露，不撑爆上下文）。 |
| **OpenCode**（子 CLI 1） | 已安装（`opencode v2.4.1`） | 原生支持 `opencode run --standalone --archived --format json --auto -m <provider/model>` 与 `OPENCODE_CONFIG` 临时配置文件注入。`--standalone` 保证**隔离私有服务，不干扰后台运行中的 OpenCode GUI/Service**；`--archived` 避免污染交互会话列表。 |
| **Kimi Code CLI**（子 CLI 2） | 已安装（`/Users/jc/.kimi-code/bin/kimi`，实测 `2.7.1`） | 原生支持通过 `KIMI_CODE_HOME=<tempDir>/kimi-home` 完全隔离配置与会话目录，配合 `kimi -m loa_target --output-format stream-json --yolo -p "<prompt>"` 实现无头零污染调用（已通过 `kimi doctor` 实测校验生成配置）。因 GUI 主工具拉起 MCP 时常缺少交互式 shell 的 `PATH`，`ToolAdapter.detect()` 同时探测 `PATH` 与常见默认目录。 |
| **Node / pnpm** | 已就绪 | `node v24.16.0`、`pnpm 12.23.0`（另有 `go 1.25.7`）。 |

---

## 2. 系统架构与核心运行流

### 2.1 Phase 1 进程拓扑（零常驻守护进程，无缝演进至 Phase 2）

Phase 1 避免复杂的系统守护进程管理：**Antigravity 通过 Stdio 拉起 `loa mcp` 进程，进程内部自动启动一个仅监听 `127.0.0.1:0`（随机空闲端口）的内嵌本地网关**。

- **优势**：零端口冲突（支持同时开多个 Antigravity 窗口）、无需手动启停后台服务、子进程退出即自动销毁临时路由 Token 与临时配置文件。
- **Phase 2 演进**：当引入本地 Web UI / 菜单栏控制面与静态 `cc-switch` 路由时，仅需将同一个 `@loa-ai/gateway` 挂载到固定端口的 `loa daemon`，`mcp-server` 自动复用该引擎或切换为 Streamable HTTP，**内核代码零重写**。

```mermaid
flowchart TD
    User["用户（Antigravity 对话）"] --> AGY["Antigravity（主工具）"]
    AGY -.->|"渐进式读取"| Skill["~/.gemini/config/skills/loa-assets/SKILL.md"]
    AGY <-->|"MCP (stdio)"| MCP["@loa-ai/mcp-server"]

    subgraph LOA["loa 进程（按会话自动托管）"]
        MCP --> Core["@loa-ai/core\n配置 / 凭证 / 配额 / 账本"]
        MCP --> ModelExec["Model 直连执行器\n(chat / image_gen)"]
        MCP --> Runner["@loa-ai/runner\n工具发现 / 临时注入 / 沙箱护栏"]
        Gateway["@loa-ai/gateway\n127.0.0.1:随机端口\n一次性 Token 鉴权 & 流量记账"]
    end

    ModelExec -->|"使用真实 Key"| Upstreams["上游订阅 API\nMiniMax Token Plan / 火山 Agent Plan"]
    Runner -->|"1. 申请一次性 Token\n2. 生成临时配置\n3. 拉起隔离进程"| ChildCLI["子 CLI 进程\nopencode / kimi"]
    ChildCLI -->|"携带 loa_ep_xxx\n仅访问本地网关"| Gateway
    Gateway -->|"校验 Token 绑定关系\n替换为真实 Key 透传"| Upstreams
```

### 2.2 核心安全不变量（Credential Isolation）

**真实订阅 API Key 永远只停留在 `loa` 进程内存中**：
1. 任何子 CLI（`opencode` / `kimi`）及其临时配置文件、环境变量、日志文件，**永远只能看到一次性路由 Token**（格式 `loa_ep_<64位随机hex>`）。
2. 每个一次性 Token 在内存中严格绑定四元组：
   `{ runId, subscriptionId, modelId, allowedProtocol, expiresAt }`
3. 子 CLI 发起的每次请求到达本地网关时，网关校验 Token 有效性并**强制覆盖/锁定目标 `model` 与上游 `baseURL`**（防止子 CLI 越权调用其他昂贵模型），替换真实 API Key 后转发上游，并截取响应 `usage` 写入本地用量账本。
4. 子进程退出、超时或异常中断时，`finally` 钩子立即**吊销该 Token 并删除 `/tmp/loa-run-<runId>/` 临时目录**。

---

## 3. 代码仓与模块化结构

```text
loa/
├── package.json                    # pnpm workspace 根配置
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── config.example.yaml             # 注释完整的配置模板
├── docs/
│   └── mvp-architecture.md         # 本文档
└── packages/
    ├── core/                       # @loa-ai/core：领域模型、Zod Schema、配置加载、凭证解析、配额引擎、用量账本
    ├── gateway/                    # @loa-ai/gateway：本地 loopback HTTP 代理、一次性 Token 注册表、Model 直连适配器
    ├── runner/                     # @loa-ai/runner：本机 CLI 探测、ToolAdapter 接口、OpenCode/Kimi 适配器、子进程生命周期管理
    ├── mcp-server/                 # @loa-ai/mcp-server：Meta-MCP Server（tools 注册）、Dynamic Skill 生成器
    └── cli/                        # @loa-ai/cli：用户命令行入口 `loa`（init / doctor / assets / sync-primary / mcp）
```

各包依赖方向严格单向无环：
`cli` → `mcp-server` → (`gateway`, `runner`) → `core`

---

## 4. 核心数据模型与配置文件 Schema（`~/.loa/config.yaml`）

配置设计遵循**“订阅（算力资产）与模型能力解耦、工具（执行器）与订阅解耦”**原则：

```yaml
version: 1

# 全局默认策略与安全护栏
defaults:
  artifact_dir: "~/.loa/artifacts"        # 生图等直连多模态产物默认落盘目录
  run_log_dir: "~/.loa/runs"              # 子 Agent 执行日志目录
  agent_timeout_sec: 300                  # 子 Agent 单次默认超时（秒）
  max_output_chars: 16000                 # 返回给主工具摘要的最大字符数（防撑爆上下文）
  allowed_cwd_roots:                      # 允许子 Agent 写入的工作目录白名单（为空时默认仅允许当前项目）
    - "~/Desktop/test"
    - "~/Projects"

# Layer 1：订阅与凭证定义
subscriptions:
  minimax-token-plan:
    display_name: "MiniMax Token Plan"
    provider_type: "minimax"
    enabled: true
    auth:
      # 支持 "env:VAR_NAME" 或 "keychain:loa/minimax-token-plan"
      secret_ref: "keychain:loa/minimax-token-plan"
    endpoints:
      anthropic: "https://api.minimaxi.com/anthropic"
      openai: "https://api.minimaxi.com/v1"
    quota:
      source: "minimax_token_plan_api"    # 支持官方查询 API + 本地记账兜底
      endpoint: "https://api.minimaxi.com/v1/api/openplatform/coding_plan/remains"
      reset_cycle: "rolling_5h_and_weekly"
    models:
      - id: "MiniMax-M3"                  # 实际可用模型 ID 按账号套餐配置
        alias: "minimax-m3"
        capabilities: ["text", "coding"]
        preferred_protocol: "anthropic"
        context_window: 200000

  volc-agent-plan:
    display_name: "火山引擎 Agent Plan"
    provider_type: "volcengine_ark"
    enabled: true
    auth:
      secret_ref: "keychain:loa/volc-agent-plan"
    endpoints:
      anthropic: "https://ark.cn-beijing.volces.com/api/plan"
      openai: "https://ark.cn-beijing.volces.com/api/plan/v3"
      image_gen: "https://ark.cn-beijing.volces.com/api/plan/v3/images/generations"
    quota:
      source: "local_ledger"              # 无公开余额 API 时采用本地网关计数估算
      reset_cycle: "monthly"
    models:
      - id: "doubao-seed-2.1-pro"         # 编程主力模型（以控制台实际 Model ID / Endpoint ID 为准）
        alias: "doubao-code"
        capabilities: ["text", "coding"]
        preferred_protocol: "openai"
        context_window: 256000
      - id: "doubao-seedream-5.0-pro"     # 生图模型
        alias: "seedream-5"
        capabilities: ["image_gen"]
        preferred_protocol: "volc_image"
        defaults:
          size: "2048x2048"

# Layer 2：本机子工具配置（支持自动探测 + 手动覆盖路径）
tools:
  opencode:
    enabled: true
    binary: "auto"                        # 自动从 PATH 探测，也可填绝对路径
    preferred_protocol: "openai"          # 支持 openai / anthropic，按订阅自动协商
    default_permission: "workspace_write"
  kimi:
    enabled: true
    binary: "auto"
    preferred_protocol: "openai"
    default_permission: "workspace_write"

# Layer 3：主工具挂载配置
primary_tool:
  name: "antigravity"
  mcp_config_path: "~/.gemini/config/mcp_config.json"
  skill_path: "~/.gemini/config/skills/loa-assets/SKILL.md"
```

---

## 5. Layer 3：Meta-MCP 接口契约

为保持主工具上下文简洁、工具意图清晰，Phase 1 暴露 **4 个高内聚原语工具**：

### 5.1 `list_capabilities`
查询当前本机可用订阅、模型能力标签、已就绪子 CLI 工具及健康状态。

- **入参**：
  ```ts
  {
    capability?: "text" | "coding" | "image_gen" | "video_gen" | "web_search";
    include_unavailable?: boolean; // 默认 false，隐藏未配置 Key 或未安装的 CLI
  }
  ```
- **出参**：
  - `subscriptions[]`：`id`、`display_name`、`status`（`ready | missing_secret | disabled`）、`models[]`（含 `id`、`alias`、`capabilities`、`preferred_protocol`）
  - `tools[]`：`id`（`opencode | kimi`）、`status`（`ready | not_installed`）、`version`、`supported_protocols`
  - 严格**不包含**任何 API Key 或敏感环境变量。

### 5.2 `get_quota_summary`
查询各订阅的剩余额度与本地统计用量，明确区分**官方精确数据**与**本地估算数据**。

- **入参**：
  ```ts
  {
    subscription?: string; // 不传则返回全部启用订阅
    refresh?: boolean;     // 是否忽略短缓存实时查询官方余额 API
  }
  ```
- **出参**：
  - 每个订阅返回：`accuracy: "api_exact" | "local_estimated"`、`window`（重置周期）、`remote_quota`（官方返回的关键余量字段，如 MiniMax 窗口余量）、`local_usage`（本地统计的调用次数、input/output tokens、生图张数）。

### 5.3 `invoke_model`
轻量直连指定订阅的模型（跳过完整编码 Agent Loop），用于生图、单次文本推理、跨模型二审等场景。

- **入参**：
  ```ts
  {
    subscription: string;                 // 订阅 ID，如 "volc-agent-plan"
    model: string;                        // 模型 ID 或 alias，如 "seedream-5"
    task_type: "text" | "image_gen";      // Phase 1 先支持 text 与 image_gen，预留 web_search / video_gen
    prompt: string;
    system_prompt?: string;               // task_type = "text" 时可选
    // task_type = "image_gen" 专用参数
    image_options?: {
      size?: string;                      // 如 "1024x1024" / "2048x2048"
      output_path?: string;               // 指定落盘路径；不传则自动写入 defaults.artifact_dir
      reference_images?: string[];        // 可选图生图参考图路径或 URL
    };
    timeout_sec?: number;                 // 默认 120
  }
  ```
- **出参**：
  - `run_id`、`subscription`、`model`、`latency_ms`、`usage`
  - 当 `task_type === "text"`：返回 `text` 内容
  - 当 `task_type === "image_gen"`：自动将上游返回的临时 URL 下载落盘，返回 `saved_files: [{ path, size, bytes }]`（防止火山临时 URL 24 小时过期）。

### 5.4 `invoke_agent`
按次动态装配 `tool × subscription × model`，通过进程级隔离拉起本机子 CLI 执行复杂编码/工程任务，**零配置污染**。

- **入参**：
  ```ts
  {
    tool: "opencode" | "kimi";            // 可扩展更多 CLI Adapter
    subscription: string;                 // 订阅 ID，如 "minimax-token-plan" / "volc-agent-plan"
    model: string;                        // 模型 ID 或 alias
    prompt: string;                       // 清晰的任务指令
    cwd: string;                          // 工作目录（必填，受 allowed_cwd_roots 护栏校验）
    permission_mode?: "read_only" | "workspace_write" | "full_auto"; // 默认 workspace_write
    timeout_sec?: number;                 // 默认取 defaults.agent_timeout_sec (300)
    extra_files?: string[];               // 可选附加上下文文件路径
  }
  ```
- **出参**：
  - `run_id`、`status`（`succeeded | failed | timed_out`）、`exit_code`、`duration_ms`
  - `summary`: 提炼后的子 Agent 最终答复（截断保护，避免撑爆主工具上下文）
  - `changed_files`: 若 `cwd` 是 Git 仓库，自动采集执行前后的文件变更清单（`git status --porcelain` diff）
  - `usage`: 本地网关实际拦截统计的 `requests` / `input_tokens` / `output_tokens`
  - `log_path`: 完整执行日志落盘路径（`~/.loa/runs/<run_id>/output.log`），主工具按需查阅。

### 5.5 Dynamic Asset Skill 生成机制（`~/.gemini/config/skills/loa-assets/SKILL.md`）

利用 Antigravity 的 **渐进式披露（Progressive Disclosure）** 机制：
- `SKILL.md` 的 YAML frontmatter 保持极简（约 50 tokens），仅声明触发意图（当用户提到使用特定订阅套餐、指定模型生图、调用 OpenCode/Kimi 执行任务、或查询额度时激活）。
- 正文由 `loa sync-primary antigravity` 自动生成当前静态资产清单快照 + 路由决策规则：
  1. 轻任务 / 多模态生图 → 优先调用 `invoke_model`；
  2. 复杂多文件编码委托 → 调用 `invoke_agent`；
  3. 不确定可用模型或额度 → 先调 `list_capabilities` / `get_quota_summary`。

---

## 6. Layer 2：子工具进程级零污染注入设计

### 6.1 统一 `ToolAdapter` 接口

```ts
export interface ToolInvocationSpec {
  runId: string;
  cwd: string;
  prompt: string;
  modelId: string;
  permissionMode: "read_only" | "workspace_write" | "full_auto";
  gatewayBaseUrl: string;       // 如 http://127.0.0.1:54321/r/openai
  ephemeralToken: string;       // loa_ep_xxx（绝非真实 Key）
  protocol: "openai" | "anthropic";
  tempDir: string;              // /tmp/loa-run-<runId>
}

export interface ToolAdapter {
  readonly id: string;
  detect(): Promise<{ installed: boolean; binaryPath?: string; version?: string }>;
  supportedProtocols(): Array<"openai" | "anthropic">;
  prepareCommand(spec: ToolInvocationSpec): Promise<{
    command: string;
    args: string[];
    env: Record<string, string>;
  }>;
  parseOutput(stdout: string, stderr: string): {
    summary: string;
    structuredEvents?: number;
  };
}
```

### 6.2 首批两个子工具的注入细节

#### Adapter 1：`opencode`（已针对本机 `v2.4.1` 验证）
1. 在 `spec.tempDir/opencode.json` 写入隔离配置：
   ```json
   {
     "$schema": "https://opencode.ai/config.json",
     "provider": {
       "loa": {
         "name": "LOA Ephemeral",
         "npm": "@ai-sdk/openai-compatible",
         "options": {
           "baseURL": "http://127.0.0.1:<port>/r/openai",
           "apiKey": "loa_ep_<token>"
         },
         "models": {
           "<modelId>": { "name": "<modelId>" }
         }
       }
     }
   }
   ```
   *(若协商协议为 `anthropic`，则 `npm` 切换为 `@ai-sdk/anthropic`，`baseURL` 切换为 `/r/anthropic`)*
2. 子进程环境变量仅追加：`OPENCODE_CONFIG=<spec.tempDir>/opencode.json`。
3. 启动命令：
   ```bash
   opencode run \
     --standalone \
     --archived \
     --format json \
     --auto \
     --model loa/<modelId> \
     "<prompt>"
   ```
4. 零污染保障：不修改 `~/.config/opencode/` 与项目内 `opencode.json`；`--standalone` 避免影响用户已打开的 OpenCode 桌面/后台服务；`--archived` 不污染会话历史。

#### Adapter 2：`kimi`（Kimi Code CLI，已针对本机 `2.7.1` 实测验证）
1. 在 `spec.tempDir/kimi-home/config.toml` 写入隔离配置：
   ```toml
   default_model = "loa_target"

   [providers.loa]
   type = "openai_legacy"   # 若走 anthropic 协议则为 "anthropic"
   base_url = "http://127.0.0.1:<port>/r/openai"
   api_key = "loa_ep_<token>"

   [models.loa_target]
   provider = "loa"
   model = "<modelId>"
   max_context_size = 200000
   ```
2. 子进程环境变量追加：`KIMI_CODE_HOME=<spec.tempDir>/kimi-home` 与 `KIMI_DISABLE_TELEMETRY=1`。
3. 启动命令：
   ```bash
   kimi -m loa_target --output-format stream-json --yolo -p "<prompt>"
   ```
   *(其中 `permission_mode` 映射：`read_only → --plan`、`workspace_write → --yolo`、`full_auto → --auto`)*
4. 零污染保障：通过 `KIMI_CODE_HOME` 完全隔离配置、日志与临时会话，绝不触碰 `~/.kimi-code/`，退出即销毁临时目录。

---

## 7. CLI 命令集与 Phase 1 验收标准

### 7.1 本地管理命令（`loa`）
- `loa init`：生成 `~/.loa/config.yaml` 模板，引导填入环境变量或写入 macOS Keychain。
- `loa doctor`：一键体检——检查订阅凭证是否就绪、网络连通性（可选）、本机子 CLI 探测（`opencode` / `kimi`）、Antigravity 挂载状态。
- `loa assets`：终端表格查看所有可用订阅、模型、工具与实时/估算配额。
- `loa sync-primary antigravity`：非破坏式合并写入 `~/.gemini/config/mcp_config.json`（自动备份原文件）并生成 `SKILL.md`。
- `loa mcp`：由 Antigravity 拉起的 Stdio Meta-MCP 服务入口（内置 loopback 网关）。

### 7.2 Phase 1 MVP 验收标准（Definition of Done）

1. **体验闭环 1（`invoke_model` 多模态直连）**：
   在 Antigravity 中自然语言输入：*“用火山引擎 Agent Plan 的 Seedream 帮我生成一张极简风格的产品图标并保存到当前目录”* → 成功调用 `invoke_model`，图片落盘本地且用量账本有记录。
2. **体验闭环 2（`invoke_agent` 交叉组合委托 + 零污染验证）**：
   - 用例 2a：在 Antigravity 中指令 *“用 OpenCode + MiniMax Token Plan 帮我给某个模块补单元测试”* → 成功拉起隔离 `opencode`，任务完成并返回改动文件摘要 + 实际 Token 用量。
   - 用例 2b：在 Antigravity 中指令 *“用 Kimi Code + 火山引擎 Agent Plan 帮我做一次代码审查”* → 成功拉起隔离 `kimi`，返回审查报告。
   - **零污染红线**：执行前后检查 `~/.config/opencode/` 与 `~/.kimi/` 的文件 mtime / sha256，确认**完全未被改动**，且 `/tmp/loa-run-*` 临时目录自动清理完毕。
3. **资产与配额感知闭环**：
   在 Antigravity 中问 *“我现在有哪些订阅和工具可用，MiniMax 还剩多少额度？”* → 成功调用 `list_capabilities` + `get_quota_summary`，准确汇报 MiniMax 官方余量与火山本地统计用量。

---

## 8. 向 Phase 2 / Phase 3 的无痛演进预留

虽然 Phase 1 保持极简无 UI，但以下边界已在设计上提前锁死，避免未来推倒重来：
1. **常驻 Daemon 与 Web UI**：`@loa-ai/gateway` 与 `@loa-ai/core` 完全独立于 stdio MCP，Phase 2 只需套一层本地 HTTP API + Web 控制面板（或 Tauri 菜单栏应用）。
2. **静态配置切换（类 `cc-switch`）**：`@loa-ai/runner` 未来只需在 `ToolAdapter` 上增加可选的 `applyStaticProfile()` 方法即可复用到静态切换面板。
3. **跨协议转换与 Failover 池**：`@loa-ai/gateway` 的路由中间件天然支持挂接 `ProtocolTranslator`（OpenAI ↔ Anthropic ↔ Gemini）与多账号轮询策略。
4. **ACP 双向流式交互**：`opencode acp` 已在本机版本中就绪，未来 `ToolAdapter` 可扩展流式通道实现长任务的实时进度与审批透传。
