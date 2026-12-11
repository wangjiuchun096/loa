# LOA (macOS Desktop) 产品构建产物、安装、更新、版本管理与变更日志规范

本文档定义 **LOA (Leader of AI)** 作为 **macOS 桌面端应用 + 后台常驻进程（Tauri v2 + Node SEA Sidecar）** 的完整产品交付体系。

---

## 1. 核心架构与构建产物（Build Artifacts）

LOA 采用 **Tauri v2 原生 macOS 壳 + 独立 Sidecar 引擎** 架构，**终端用户不需要安装 Node.js、pnpm 或 Rust**：

- **原生壳（`apps/desktop/src-tauri`）**：极轻 Rust/Tauri v2 应用，提供原生窗口（macOS WebKit `WKWebView`）、顶部菜单栏常驻托盘（Tray）、关闭窗口缩回托盘不退出、开机自启（`tauri-plugin-autostart`）、一键安装 `loa` CLI 软链、以及应用内自动更新（`tauri-plugin-updater`）。
- **后台引擎（`loa-engine` Sidecar）**：通过 [scripts/build-sidecar.mjs](../scripts/build-sidecar.mjs) 用 Node 24 SEA（Single Executable Application）将全部 TS 核心（`core` / `gateway` / `runner` / `mcp-server` / `daemon` / `cli`）与本地 Web UI 静态资源打包进一个**独立 Mach-O 原生可执行文件**，内嵌在 `LOA.app/Contents/MacOS/loa-engine`。

| 产物类型 | 文件名示例 | 用途与分发渠道 |
|---|---|---|
| **主力桌面安装包** | `LOA_0.2.0_aarch64.dmg`<br>`LOA_0.2.0_x64.dmg` | **GitHub Releases** 首选下载（拖进 `/Applications` 即用）；同时可供个人 Homebrew Tap 的 Cask 引用 |
| **应用内自动更新包** | `LOA.app.tar.gz` + `.sig`<br>`latest.json` | 随 GitHub Release 自动上传，供 `tauri-plugin-updater` 做签名校验与一键静默升级 |
| **内置 CLI 工具** | `LOA.app/Contents/MacOS/loa-engine` | 无需额外下载，桌面端菜单栏 / 设置页点击「Install `loa` CLI to PATH」即可软链为 `~/.local/bin/loa` |
| **可选纯 CLI 副产物** | `dist-release/`（个人无作用域 npm 包 `loa-cli`，无需 npm 组织账号）<br>`release/loa-v0.2.0-node.tar.gz` | 面向无桌面环境 / CI / 偏好纯终端安装的用户（完全可选） |

---

## 2. 用户如何首次安装（First-Time Install）

### 方式 1：下载 `.dmg`（推荐，零前置依赖）
1. 从 GitHub Releases 下载对应架构的安装包（Apple Silicon 选 `aarch64.dmg`，Intel 选 `x64.dmg`）；
2. 双击挂载并将 **LOA.app** 拖入 `/Applications`；
3. 打开 **LOA**：
   - 后台自动启动 `loa-engine` Daemon（`127.0.0.1:4318`，SQLite WAL + 代理网关 + Streamable HTTP MCP）；
   - 顶部菜单栏出现 LOA 图标，关闭窗口仅缩回菜单栏，后台持续服务；
   - 在 **Primary & System** 页面一键点击：
     - **Install `loa` CLI to PATH**（将内置引擎软链到 `~/.local/bin/loa`）
     - **Launch at Login**（开启 macOS 开机自启）
     - **Sync Primary Tool**（一键挂载 Antigravity / Claude Code / Cursor / Claude Desktop）

### 方式 2：个人 Homebrew Cask（无需组织账号）
在你的个人 GitHub 仓库建一个 `homebrew-tap` 仓库并放入 `Casks/loa.rb`：
```bash
brew install --cask <你的GitHub用户名>/tap/loa
# 未公证阶段如遇 Gatekeeper 提示，可使用：
brew install --cask --no-quarantine <你的GitHub用户名>/tap/loa
```

### 方式 3（可选）：个人 npm 账号纯 CLI
无需 npm 组织账号，使用无作用域包名（如 `loa-cli`）即可通过个人免费 npm 账号发布：
```bash
npm install -g loa-cli
```

---

## 3. 后续如何平滑更新（Upgrade & Migration）

### 3.1 更新路径
- **桌面端应用内自动更新（推荐）**：
  - 点击 **Primary & System → Check Desktop Update**（或启动检查），`tauri-plugin-updater` 自动读取 GitHub Releases 的 `latest.json`，展示当前版本的 `CHANGELOG.md` 变更摘要，验签后下载 `LOA.app.tar.gz` 替换应用并重启。
  - *注：应用内签名更新只需生成一对免费 Tauri Ed25519 密钥（`pnpm --dir apps/desktop run tauri signer generate`）配置到 `TAURI_SIGNING_PRIVATE_KEY` 与 `tauri.conf.json` `pubkey`，不需要 Apple 开发者账号即可做包体防篡改校验；若要消除 macOS Gatekeeper 弹窗，后续再接入 Apple Developer 签名公证。*
- **Homebrew Cask 更新**：`brew upgrade --cask loa`
- **手工覆盖更新**：下载新版 `.dmg` 拖入 `/Applications` 替换即可。

### 3.2 升级数据安全与零断连保障
1. **程序与用户数据完全分离**：新版 `.app` 覆盖 `/Applications/LOA.app` 时，用户数据目录 `~/.loa/`（`config.yaml`、`loa.db`、`backups/`）与 macOS Keychain 凭证完好无损。
2. **CLI 软链自动生效**：`~/.local/bin/loa` 指向 `/Applications/LOA.app/Contents/MacOS/loa-engine`，覆盖升级 `.app` 后终端 `loa` 自动变为最新版本，无需重新配置。
3. **SQLite 与配置自动兼容**：`~/.loa/loa.db` 通过 `PRAGMA user_version` 幂等迁移表结构，`config.yaml` 新增字段均在 Zod Schema 提供安全默认值。
4. **后台进程无缝接管**：若用户开启了独立 LaunchAgent 后台服务，新版 App 启动时会探测 `127.0.0.1:4318` 避免端口冲突；托管 Sidecar 模式下，App 退出/重启会自动优雅回收旧进程并拉起新版本引擎。

---

## 4. 版本号如何更新（Versioning）

采用 **SemVer 2.0.0**（`MAJOR.MINOR.PATCH[-prerelease]`）+ **自动化多处同步**，杜绝 JS / Rust / Tauri / UI 版本漂移。完整判定规则见根目录 [AGENTS.md](../AGENTS.md)：

| 级别 | 触发条件（按类型与体量） |
|---|---|
| **不升版（仅记 `[Unreleased]`）** | 多轮迭代尚未验收完，或纯文档/测试/注释改动 |
| **`patch`** (`0.3.0 → 0.3.1`) | Bug 修复、安全加固、小体量 UX/样式微调、构建与发布流程改进 |
| **`minor`** (`0.3.1 → 0.4.0`) | 新增完整面向用户的功能模块、新视图、新工具适配、较大体量向后兼容重构 |
| **`major`** (`0.x → 1.0.0`) | 正式大版本里程碑或破坏性不兼容变更（需人工确认） |

一条命令同步全部版本位置（`package.json`、`version.ts`、`ui/index.html`、`tauri.conf.json`、`Cargo.toml`、`Cargo.lock`、`CHANGELOG.md`）：
```bash
# 预览变更
node scripts/release.mjs bump patch --dry-run

# 正式递增
pnpm run version:bump -- patch   # 或 minor / major / 0.3.1
```

日常开发验证与本机快速安装：
```bash
# 1. 日常改 UI / Daemon / API：隔离端口启动本地开发服务（不冲突 4318 生产 App）
pnpm run dev                     # 打开 http://127.0.0.1:4319

# 2. 改动 Rust 桌面壳（托盘/窗口/插件）：开发态拉起原生窗口
pnpm run desktop:dev

# 3. 验收完毕，免挂载 .dmg 一键覆盖更新本机 /Applications/LOA.app
pnpm run desktop:install -- --build
```

正式发版标准动作：
```bash
./node_modules/.bin/tsc -b --noEmit
./node_modules/.bin/tsc -b
./node_modules/.bin/vitest run
git add -A && git commit -m "chore(release): v0.3.1"
git tag -a v0.3.1 -m "Release v0.3.1"
git push origin main --follow-tags   # 触发 .github/workflows/release.yml 自动打包发布
```

---

## 5. 变更日志如何写（Changelog）

遵循 **Keep a Changelog 1.1.0** + **Conventional Commits**，维护根目录 [CHANGELOG.md](../CHANGELOG.md)：
- 顶部始终保留 `## [Unreleased]`，日常开发合入面向用户的改动时顺手写入；
- 按 `Added` / `Changed` / `Deprecated` / `Removed` / `Fixed` / `Security` 分组，**写给桌面端最终用户看**（说明新增了什么体验、修复了什么问题、升级有无注意事项）；
- 运行 `pnpm run version:bump` 时自动将 `[Unreleased]` 归档为 `## [X.Y.Z] - YYYY-MM-DD`；
- GitHub Actions 通过 `node scripts/release.mjs notes X.Y.Z` 抽取该段内容，同步写入 **GitHub Release 页面** 与 **桌面端应用内更新弹窗（`latest.json`）**。
