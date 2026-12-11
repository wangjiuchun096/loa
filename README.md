# LOA (Leader of AI)

**本地 AI 资产控制面 + 面向任意主工具的统一调度赋能层（Meta-MCP & Dynamic Skill & Local Web UI）**

不造新的聊天/编码 UI 外壳，而是让你留在最顺手的主工具（如 **Antigravity**、**Claude Code**、**Cursor**、**Claude Desktop**）中，按次动态组合并调度全机的 AI 订阅套餐、模型能力与本机 CLI 工具（**OpenCode**、**Kimi Code**、**Claude Code**），支持：
- **配额感知智能选路（`subscription: "auto"`）**与 **OpenAI ↔ Anthropic 网关跨协议互转 + 429/5xx 自动 Failover**
- **常驻本地控制面 Daemon（`loa daemon`）+ SQLite WAL 账本 + Streamable HTTP MCP (`/mcp`) + 本地 Web 管理界面（`loa ui`）**
- **类 `cc-switch` 静态 Profile 切换（`loa switch`）**：默认走本地网关静态代理，真实 API Key 仍留在 macOS Keychain，并支持一键备份与还原
- **全程进程级隔离、零配置污染、真实 API Key 绝不暴露给子工具**

## 架构概览

```text
apps/
└── desktop/     # Tauri v2 macOS 桌面应用（原生窗口 + 顶部菜单栏托盘 + 开机自启 + 应用内自动更新 + 托管 Node SEA Sidecar）

packages/
├── core/        # @loa-ai/core       配置 Schema、版本单一真相源、SEA 运行时检测、Keychain 凭证、SQLite WAL 账本、配额与智能路由
├── gateway/     # @loa-ai/gateway    127.0.0.1 一次性/静态 Token 代理网关、OpenAI ↔ Anthropic 互转与 Failover、模型直连（text / image_gen / web_search）
├── runner/      # @loa-ai/runner     本机 CLI 探测、ToolAdapter（OpenCode / Kimi / Claude Code）、零污染隔离执行器、静态 Profile 切换器
├── mcp-server/  # @loa-ai/mcp-server Meta-MCP Server（Stdio & Streamable HTTP）与多主工具同步器
├── daemon/      # @loa-ai/daemon     常驻控制面 HTTP Server、REST API、macOS LaunchAgent 生命周期、离线本地 Web 控制面板
└── cli/         # @loa-ai/cli        `loa` 全局命令行入口（同时作为 Sidecar 二进制入口）
```

详细设计见：
- [docs/mvp-architecture.md](docs/mvp-architecture.md)（架构与协议设计）
- [docs/release-and-distribution.md](docs/release-and-distribution.md)（构建产物、安装、更新、版本管理与变更日志规范）
- [CHANGELOG.md](CHANGELOG.md)（变更日志）

---

## 安装与构建（macOS 桌面端为主）

### 方式 1：macOS 桌面安装包（推荐，终端用户无需装 Node.js）
1. 从 GitHub Releases 下载 `LOA_x.y.z_aarch64.dmg`（Apple Silicon）或 `LOA_x.y.z_x64.dmg`（Intel），拖入 `/Applications`；
2. 打开 **LOA.app**：自动拉起后台常驻引擎并在顶部菜单栏常驻，关闭窗口不中断后台 MCP 与代理服务；
3. 在 **Primary & System** 页面一键点击 **Install `loa` CLI to PATH**（无需 npm / Node.js）、开启 **Launch at Login**、一键挂载主工具，后续通过应用内 **Check Desktop Update** 自动更新。

### 方式 2：本地源码开发与打包 `.dmg`
> 构建桌面端需要 Node.js >= 22.13、pnpm 与 Rust 工具链（`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`）。

```bash
pnpm install
pnpm run build
pnpm run test

# 仅构建独立 Node SEA Sidecar 二进制（无需 Rust）
pnpm run sidecar:build

# 构建完整 macOS 桌面应用（LOA.app + .dmg + Updater 产物，需 Rust）
pnpm run desktop:build
```

### 方式 3（可选）：个人 npm 账号纯 CLI
无需 npm 组织账号，使用无作用域包 `loa-cli`：
```bash
npm install -g loa-cli
```

---

## 快速开始

### 1. 初始化配置与凭证
```bash
loa init

# 推荐 A：启动本地 Web 控制面板可视化录入凭证、查看配额与切换工具
loa ui

# 推荐 B：纯命令行写入 macOS Keychain（不在配置文件留明文）
loa secret set minimax-token-plan --value "<你的 MiniMax Token Plan Key>"
loa secret set volc-agent-plan --value "<你的火山引擎 Agent Plan Key>"
```

### 2. 体检与挂载主工具
```bash
loa doctor
loa route --capability coding --tool claude --refresh-quota

# 挂载到 Antigravity（支持 --transport stdio 或 http）
loa sync-primary antigravity
# 也支持 claude-code / cursor / claude-desktop
loa sync-primary cursor --transport http
```

### 3. 常驻 Daemon 与静态 Profile 切换（`cc-switch`）
```bash
# 启停常驻控制面（默认 127.0.0.1:4318）
loa daemon start
loa daemon status
loa daemon install-service    # macOS LaunchAgent 开机自启

# 为交互式终端 CLI 绑定静态 Profile（默认 gateway 模式，真实 Key 留在 Keychain）
loa switch apply claude -s minimax-token-plan -m MiniMax-M3
loa switch status
loa switch restore claude     # 一键还原切换前的原始配置

# 查看 SQLite 中的子 Agent 运行记录
loa runs --limit 20
```

### 4. 终端直测
```bash
loa assets --refresh-quota

loa invoke-model -s auto -t image_gen -p "minimalist geometric app icon for a local AI router"

loa invoke-agent --tool claude -s auto --permission read_only --cwd /path/to/project -p "Summarize this repository in 3 bullets"
```
