# LOA 项目开发、测试与发版固定流程规范

本文件为仓库级固定规则，所有 AI 编程助手（Antigravity / Claude Code / Cursor 等）与协作者在修改本项目时必须严格遵守。

- **远程仓库**：`https://github.com/wangjiuchun096/loa`（主分支 `main`）
- **版本单一真相源脚本**：`scripts/release.mjs`
- **构建与分发详细文档**：`docs/release-and-distribution.md`

---

## 1. 日常需求修改与分层测试流程（不每次重装 `.dmg`）

收到用户的修改需求后，按以下 3 层验证，**不要在未验收前反复打 `.dmg` 让用户重装**：

### Tier 1：Web 控制面板 UI / Daemon / API / Core / Gateway / Runner / MCP / CLI（绝大多数需求）
1. 修改代码并跑基础检查（直接调用本地二进制，禁止 `pnpm exec`，禁止管道吞退出码）：
   ```bash
   ./node_modules/.bin/tsc -b --noEmit
   ./node_modules/.bin/tsc -b
   ./node_modules/.bin/vitest run
   ```
2. 启动隔离端口本地开发服务进行验收：
   ```bash
   pnpm run dev   # 默认监听 http://127.0.0.1:4319
   ```
   - `scripts/dev-server.mjs` 直接从 `packages/daemon/ui` 读取前端源码（改完刷新浏览器即生效），且**不写入 `~/.loa/daemon.pid`**，可与用户本机运行中的 `/Applications/LOA.app`（`4318`）安全共存。
   - 若改动涉及 UI 渲染或交互，助手应先自检页面与浏览器控制台无报错，再提供 `http://127.0.0.1:4319` 给用户确认。

### Tier 2：macOS 桌面壳改动（`apps/desktop/src-tauri/`：托盘、窗口、开机自启、Tauri 指令）
1. 临时退出正在运行的 `/Applications/LOA.app`（避免 `4318` 端口被旧进程占用导致 `external_daemon` 附着）。
2. 运行 `pnpm run desktop:dev` 拉起开发态原生桌面窗口与菜单栏托盘实测。

### Tier 3：验收完成，更新本机桌面应用 / 正式发版
- **本机一键覆盖升级（免手动挂载 `.dmg` 拖拽）**：
  ```bash
  pnpm run desktop:install -- --build
  ```
  自动构建并退出旧 `LOA.app`、用新版替换 `/Applications/LOA.app` 并重新打开，完整保留 `~/.loa/` 配置、SQLite 账本、Keychain 密钥与 `~/.local/bin/loa` 软链。
- **正式发版到 GitHub Releases**：按第 2~4 节执行升版、记录变更日志、打 Tag 并推送，触发 `.github/workflows/release.yml` 自动产出 `aarch64` / `x64` `.dmg`。

---

## 2. 版本号升级判定标准（SemVer 2.0.0）

每次用户确认一轮修改验收通过、准备提交发版时，必须按**更新类型与体量**决定版本号级别：

| 级别 | 版本变化示例 | 适用场景（类型与体量） | 是否需用户二次确认 |
|---|---|---|---|
| **暂不升版** | 保持当前版本，仅记入 `## [Unreleased]` | 连续多轮迭代中尚未验收完毕；或纯 `docs:` / `test:` / 内部注释与工程杂项且不影响用户交付物 | 否 |
| **`patch`** | `0.3.0 → 0.3.1` | Bug 修复（`fix:`）、安全加固（`security:`）、小体量体验优化 / 样式文案微调 / 局部交互改进、打包发布流程修正 | 否（默认执行） |
| **`minor`** | `0.3.1 → 0.4.0` | 新增面向用户的完整功能模块、新页面/视图、新工具/模型适配器、新 CLI/API 能力，或较大体量的 UI/架构重构（保持向后兼容） | 否（说明判定理由） |
| **`major`** | `0.x → 1.0.0` / `1.x → 2.0.0` | 首个正式稳定大版本，或包含不向后兼容的配置 Schema / 数据库 / CLI / MCP 协议破坏性变更（`BREAKING CHANGE`） | **必须先征得用户确认** |

---

## 3. 变更日志（`CHANGELOG.md`）固定规范

1. 根目录 `CHANGELOG.md` 遵循 **Keep a Changelog 1.1.0**，顶部**始终保留 `## [Unreleased]`**。
2. 每次面向用户的代码改动，在提交前必须将面向最终用户的清晰条目写入 `## [Unreleased]` 对应分组下：
   - `### Added`（新增功能）
   - `### Changed`（体验与行为变更）
   - `### Fixed`（问题修复）
   - `### Removed`（移除项）
   - `### Security`（安全修复）
3. 严禁手工零散修改各处版本号，**必须通过统一脚本执行升版**：
   ```bash
   node scripts/release.mjs bump <patch|minor|major>
   ```
   该脚本会自动同步以下全部位置并将 `## [Unreleased]` 归档为 `## [X.Y.Z] - YYYY-MM-DD`：
   - 根目录及全部 `packages/*`、`apps/*` 的 `package.json`
   - `packages/core/src/version.ts`
   - `packages/daemon/ui/index.html`（侧边栏版本号占位）
   - `apps/desktop/src-tauri/tauri.conf.json`
   - `apps/desktop/src-tauri/Cargo.toml` 与 `Cargo.lock`（`loa-desktop`）
   - `CHANGELOG.md`

---

## 4. 固定提交与发版操作清单

1. **Conventional Commits**：提交信息统一使用 `feat(<scope>): ...`、`fix(<scope>): ...`、`refactor(<scope>): ...`、`docs: ...`、`chore(release): vX.Y.Z`。
2. **正式发版固定 4 步**（仅在全量校验退出码为 `0` 后执行）：
   ```bash
   # 1. 确认 CHANGELOG.md 的 ## [Unreleased] 已写好面向用户的变更条目
   # 2. 统一升版并归档 CHANGELOG
   node scripts/release.mjs bump <patch|minor|major>

   # 3. 再次执行全量类型检查、编译与单元测试（必须全部 exit 0）
   ./node_modules/.bin/tsc -b --noEmit
   ./node_modules/.bin/tsc -b
   ./node_modules/.bin/vitest run

   # 4. 提交、打 annotated tag 并推送到 GitHub（触发 Release CI）
   git add -A
   git commit -m "chore(release): vX.Y.Z"
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin main --follow-tags
   ```
3. **每次完成改动的回复规范**：
   - 说明本次改动的测试结果（`typecheck` / `build` / `test` 与本地研发服务验收情况）；
   - 明确给出建议的版本归类（留待 `[Unreleased]` 继续验收 / 升 `patch` / 升 `minor`）；
   - 如涉及桌面端安装更新，询问或告知是否执行 `pnpm run desktop:install -- --build` 覆盖本机 `/Applications/LOA.app` 或直接推送新 Tag 发版。
