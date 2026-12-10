# LOA (Leader of AI)

**本地 AI 资产控制面 + 面向任意主工具的统一调度赋能层（Meta-MCP & Dynamic Skill）**

不造新的聊天/编码 UI 外壳，而是让你留在最顺手的主工具（如 **Antigravity**）中，按次动态组合并调度全机的 AI 订阅套餐、模型能力与本机 CLI 工具（如 **OpenCode**、**Kimi Code**、**Claude Code**），支持**配额感知智能选路（`subscription: "auto"`）**、**OpenAI ↔ Anthropic 网关跨协议互转**、**429/5xx 自动 Failover**，全程**进程级隔离、零配置污染、真实 API Key 绝不暴露给子工具**。

## 架构概览

```text
packages/
├── core/        # @loa-ai/core       配置 Schema、凭证解析（Env / macOS Keychain）、官方配额引擎、智能选路引擎、本地用量账本
├── gateway/     # @loa-ai/gateway    127.0.0.1 一次性 Token 代理网关、OpenAI ↔ Anthropic 跨协议转换与 Failover、模型直连执行器
├── runner/      # @loa-ai/runner     本机 CLI 探测、ToolAdapter（OpenCode / Kimi / Claude Code）、零污染隔离执行器
├── mcp-server/  # @loa-ai/mcp-server Meta-MCP Server（4 个原语）与 Antigravity Dynamic Skill 同步器
└── cli/         # @loa-ai/cli        `loa` 全局命令行入口
```

详细设计见 [docs/mvp-architecture.md](docs/mvp-architecture.md)、[docs/handoff.md](docs/handoff.md) 与 [ai-hub-concept.md](ai-hub-concept.md)。

## 快速开始

### 1. 构建、测试与全局命令链接

```bash
pnpm install
./node_modules/.bin/tsc -b && chmod +x packages/cli/dist/bin.js
./node_modules/.bin/vitest run

# 将 loa 链接到 PATH（任意目录可直接运行 loa）
ln -sf "$(pwd)/packages/cli/dist/bin.js" "$(dirname "$(which node)")/loa"
loa --version
```

### 2. 初始化配置与凭证

```bash
# 生成 ~/.loa/config.yaml
loa init

# 方式 A：写入 macOS Keychain（推荐，不在配置文件留明文）
loa secret set minimax-token-plan --value "<你的 MiniMax Token Plan Key>"
loa secret set volc-agent-plan --value "<你的火山引擎 Agent Plan Key>"

# 方式 B：直接通过环境变量注入（需确保主工具环境可见）
export MINIMAX_TOKEN_PLAN_KEY="<你的 Key>"
export VOLC_AGENT_PLAN_KEY="<你的 Key>"
```

### 3. 体检并挂载到 Antigravity

```bash
# 检查订阅凭证、本机 CLI（opencode / kimi / claude）与挂载状态
loa doctor

# 预览配额感知智能选路与 Failover 顺序
loa route --capability coding --tool claude --refresh-quota

# 非破坏式挂载 Meta-MCP（~/.gemini/config/mcp_config.json）与 Dynamic Skill 到 Antigravity（自动备份原文件）
loa sync-primary antigravity
```

### 4. 终端直测（可选）

```bash
# 查看资产与官方实时配额
loa assets --refresh-quota

# 智能选路直连生图（自动选中具备 image_gen 能力的最优订阅）
loa invoke-model \
  -s auto \
  -t image_gen \
  -p "minimalist geometric app icon for a local AI router"

# 零污染拉起 Claude Code + 智能配额选路（自动 Failover，支持跨协议转换）
loa invoke-agent \
  --tool claude \
  -s auto \
  --permission read_only \
  --cwd /path/to/your/project \
  -p "Summarize this repository structure in 3 bullets"

# 手动指定 OpenCode + MiniMax 执行子任务
loa invoke-agent \
  --tool opencode \
  -s minimax-token-plan \
  -m minimax-m3 \
  --cwd /path/to/your/project \
  -p "Explain the project structure briefly"
```
