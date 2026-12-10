# LOA (Leader of AI)

**本地 AI 资产控制面 + 面向任意主工具的统一调度赋能层（Meta-MCP & Dynamic Skill）**

不造新的聊天/编码 UI 外壳，而是让你留在最顺手的主工具（如 **Antigravity**）中，按次动态组合并调度全机的 AI 订阅套餐、模型能力与本机 CLI 工具（如 **OpenCode**、**Kimi Code**），全程**进程级隔离、零配置污染、真实 API Key 绝不暴露给子工具**。

## 架构概览

```text
packages/
├── core/        # @loa-ai/core       配置 Schema、凭证解析（Env / macOS Keychain）、配额引擎、本地用量账本
├── gateway/     # @loa-ai/gateway    127.0.0.1 一次性 Token 代理网关、模型直连执行器（文本 / Seedream 生图落盘）
├── runner/      # @loa-ai/runner     本机 CLI 探测、ToolAdapter（OpenCode / Kimi）、零污染隔离执行器
├── mcp-server/  # @loa-ai/mcp-server Meta-MCP Server（4 个原语）与 Antigravity Dynamic Skill 同步器
└── cli/         # @loa-ai/cli        `loa` 命令行入口
```

详细设计见 [docs/mvp-architecture.md](docs/mvp-architecture.md) 与 [ai-hub-concept.md](ai-hub-concept.md)。

## 快速开始（Phase 1 Headless MVP）

### 1. 构建与测试

```bash
pnpm install
./node_modules/.bin/tsc -b
./node_modules/.bin/vitest run
```

### 2. 初始化配置与凭证

```bash
# 生成 ~/.loa/config.yaml
node packages/cli/dist/bin.js init

# 方式 A：写入 macOS Keychain（推荐，不在配置文件留明文）
node packages/cli/dist/bin.js secret set minimax-token-plan --value "<你的 MiniMax Token Plan Key>"
node packages/cli/dist/bin.js secret set volc-agent-plan --value "<你的火山引擎 Agent Plan Key>"
# 然后把 ~/.loa/config.yaml 中的 secret_ref 改为：
#   keychain:loa/minimax-token-plan
#   keychain:loa/volc-agent-plan

# 方式 B：直接通过环境变量注入（需确保主工具环境可见）
export MINIMAX_TOKEN_PLAN_KEY="<你的 Key>"
export VOLC_AGENT_PLAN_KEY="<你的 Key>"
```

### 3. 体检并挂载到 Antigravity

```bash
# 检查订阅凭证、本机 CLI（opencode / kimi）与挂载状态
node packages/cli/dist/bin.js doctor

# 非破坏式挂载 Meta-MCP（~/.gemini/config/mcp_config.json）与 Dynamic Skill 到 Antigravity（自动备份原文件）
node packages/cli/dist/bin.js sync-primary antigravity
```

### 4. 终端直测（可选）

```bash
# 查看资产与配额
node packages/cli/dist/bin.js assets --refresh-quota

# 直连火山 Seedream 生图
node packages/cli/dist/bin.js invoke-model \
  -s volc-agent-plan \
  -m seedream-5 \
  -t image_gen \
  -p "minimalist geometric app icon for a local AI router"

# 零污染拉起 OpenCode + MiniMax 执行子任务
node packages/cli/dist/bin.js invoke-agent \
  --tool opencode \
  -s minimax-token-plan \
  -m minimax-m3 \
  --cwd /path/to/your/project \
  -p "Explain the project structure briefly"
```
