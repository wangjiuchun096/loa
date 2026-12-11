export const STORAGE_KEY = "loa.ui.lang";
export const DEFAULT_LOCALE = "en";

export const SUPPORTED_LOCALES = [
  { code: "en", label: "English", intlLocale: "en-US" },
  { code: "zh-CN", label: "简体中文", intlLocale: "zh-CN" },
  { code: "zh-TW", label: "繁體中文", intlLocale: "zh-TW" },
];

export const MESSAGES = {
  en: {
    "app.title": "LOA — Local AI Asset Control Plane",
    "lang.label": "Language",
    "nav.ariaLabel": "Control Plane Sections",
    "nav.overview": "Overview & Quotas",
    "nav.subscriptions": "Subscriptions",
    "nav.routing": "Routing Lab",
    "nav.tools": "Tools & Switch",
    "nav.runs": "Runs & Ledger",
    "nav.system": "Primary & System",

    "daemon.online": "Daemon Online",
    "daemon.offline": "Daemon Offline",
    "daemon.meta": "{host} · pid {pid}",

    "section.overview.title": "Overview & Quotas",
    "section.overview.subtitle":
      "Real-time subscription quotas, local gateway traffic, and active AI assets.",
    "section.subscriptions.title": "Subscriptions & Credentials",
    "section.subscriptions.subtitle":
      "Manage subscriptions, models, and macOS Keychain secrets without storing plaintext keys.",
    "section.routing.title": "Smart Routing Lab",
    "section.routing.subtitle":
      "Simulate quota-aware auto-routing, protocol translation, and failover order.",
    "section.tools.title": "Local Tools & Static Switch",
    "section.tools.subtitle":
      "Inspect installed CLI tools and bind static profiles (cc-switch) with backup & restore.",
    "section.runs.title": "Runs & Usage Ledger",
    "section.runs.subtitle":
      "Browse SQLite-backed CLI agent execution history, changed files, and gateway traffic.",
    "section.system.title": "Primary Tools & System",
    "section.system.subtitle":
      "One-click mount Meta-MCP to your primary tool and inspect daemon/update status.",

    "actions.refresh": "Refresh",
    "actions.liveQuotaSync": "Live Quota Sync",
    "actions.viewAllRuns": "View all runs",
    "actions.cancel": "Cancel",
    "actions.close": "Close",
    "actions.edit": "Edit",
    "actions.delete": "Delete",
    "actions.enable": "Enable",
    "actions.disable": "Disable",
    "actions.log": "Log",
    "actions.viewLog": "View Log",

    "overview.quotaHealth": "Subscription Quota Health",
    "overview.quotaHealthNote": "Official exact API/CLI windows & local SQLite ledger",
    "overview.recentRuns": "Recent Agent Runs",
    "overview.recentRunsCaption": "Recent delegated CLI agent runs",
    "overview.kpi.totalRequests": "Total Requests",
    "overview.kpi.totalRequestsSub": "{ok} ok · {err} err",
    "overview.kpi.totalTokens": "Total Tokens",
    "overview.kpi.totalTokensSub": "in {input} / out {output}",
    "overview.kpi.generatedImages": "Generated Images",
    "overview.kpi.generatedImagesSub": "Direct multimodal artifacts",
    "overview.kpi.localCliTools": "Local CLI Tools",
    "overview.kpi.localCliToolsSub": "{count} static switch active",

    "quota.apiExact": "API Exact",
    "quota.localEstimated": "Local Estimated",
    "quota.resetsInHours": " · resets in {value}h",
    "quota.resetsInDays": " · resets in {value}d",
    "quota.pctLeft": "{pct}% left",
    "quota.cycleFallback": "Cycle: {cycle} (local ledger counting)",
    "quota.localUsage":
      "Local usage: <strong>{reqs}</strong> reqs · <strong>{tokens}</strong> tokens · <strong>{imgs}</strong> imgs",

    "table.runId": "Run ID",
    "table.time": "Time",
    "table.tool": "Tool",
    "table.subModel": "Subscription / Model",
    "table.status": "Status",
    "table.changedFiles": "Changed Files",
    "table.tokens": "Tokens",
    "table.duration": "Duration",
    "table.action": "Action",
    "table.log": "Log",
    "table.kind": "Kind",
    "table.subscription": "Subscription",
    "table.model": "Model",
    "table.protocol": "Protocol",
    "table.tokensImgs": "Tokens / Imgs",
    "table.latency": "Latency",
    "table.emptyRuns": "No agent runs recorded yet.",
    "table.emptyUsage": "No usage records logged yet.",
    "table.imgSuffix": " · {count} img",

    "status.succeeded": "succeeded",
    "status.failed": "failed",
    "status.timed_out": "timed_out",
    "status.ok": "ok",
    "status.error": "error",

    "subs.heading": "Configured Subscriptions & Models",
    "subs.storeSecret": "Store Keychain Secret",
    "subs.addBtn": "+ Add Subscription",
    "subs.empty": "No subscriptions configured yet.",
    "subs.badge.disabled": "Disabled",
    "subs.badge.secretReady": "Secret Ready",
    "subs.badge.missingSecret": "Missing Secret",
    "subs.secretRefLabel": "Secret ref:",
    "subs.quotaLabel": "Quota:",

    "routing.heading": "Quota-Aware Routing Simulator",
    "routing.descriptionHtml":
      'Preview how <code>subscription: "auto"</code> scores candidates and orders automatic failover.',
    "routing.capability": "Capability",
    "routing.cap.coding": "coding",
    "routing.cap.text": "text",
    "routing.cap.image_gen": "image_gen",
    "routing.cap.web_search": "web_search",
    "routing.cap.video_gen": "video_gen",
    "routing.cliTool": "CLI Tool (Protocol Fit)",
    "routing.toolAny": "(Direct Model / Any)",
    "routing.bypassCache": "Bypass quota cache",
    "routing.evaluateBtn": "Evaluate Route",
    "routing.selectedPrimary": "Selected Primary",
    "routing.failover": "Failover #{index}",
    "routing.protoTranslated": "{client} → {upstream} (translated)",
    "routing.protoDirect": "{client} (direct)",
    "routing.direct": "direct",
    "routing.protocolMeta": "{subId} · protocol: {proto}",
    "routing.score": "Score {score}",
    "routing.noRoute": "No Route",

    "tools.heading": "Local CLI Tools & Static Profile Switcher",
    "tools.note": "Bind a subscription to interactive CLI configs with automatic backup & restore",
    "tools.badge.installed": "Installed",
    "tools.badge.notFound": "Not Found",
    "tools.activeProfile": "Static Profile Active ({mode})",
    "tools.protocolLine": "Protocol: {client} → {upstream}",
    "tools.targetLine": "Target: {path}",
    "tools.noOverride": "No static override applied (clean native config).",
    "tools.binaryLabel": "Binary:",
    "tools.notDetected": "not detected",
    "tools.protocolsLabel": "Protocols:",
    "tools.changeProfile": "Change Static Profile",
    "tools.applyProfile": "Apply Static Profile",
    "tools.restoreOriginal": "Restore Original",

    "runs.heading": "Agent Run History (SQLite WAL)",
    "runs.allRunsCaption": "Full delegated CLI agent run history",
    "runs.usageHeading": "Recent Gateway & Direct Usage Records",
    "runs.usageCaption": "Recent gateway and direct model usage ledger entries",

    "system.desktopHeading": "LOA macOS Desktop Controls",
    "system.tauriBadge": "Tauri Native",
    "system.desktopDescHtml":
      "Manage the bundled <code>loa</code> CLI command, login autostart, and in-app desktop updates.",
    "system.installCliHtml": "Install <code>loa</code> CLI to PATH",
    "system.autostartLoading": "Launch at Login: ...",
    "system.autostartOn": "Launch at Login: ON",
    "system.autostartOff": "Launch at Login: OFF",
    "system.autostartUnavailable": "Launch at Login: Unavailable",
    "system.openLoaHome": "Open ~/.loa in Finder",
    "system.checkDesktopUpdate": "Check Desktop Update",
    "system.desktopStatusOutput": "Bundled CLI: {cliPath}\nSidecar mode: {mode}",

    "system.primaryHeading": "Primary Tool Empowerment (One-Click Sync)",
    "system.primaryDesc":
      "Register LOA Meta-MCP into your favorite primary IDE/CLI without breaking existing MCP entries (automatic backup created).",
    "system.primaryTool": "Primary Tool",
    "system.target.antigravity": "Antigravity (MCP + Dynamic Skill)",
    "system.target.claudeCode": "Claude Code (~/.claude.json)",
    "system.target.cursor": "Cursor (~/.cursor/mcp.json)",
    "system.target.claudeDesktop": "Claude Desktop",
    "system.mcpTransport": "MCP Transport",
    "system.transport.stdio": "stdio (zero-daemon, auto-managed)",
    "system.transport.http": "Streamable HTTP (shared daemon /mcp)",
    "system.syncPrimaryBtn": "Sync Primary Tool",

    "system.infoHeading": "System, Installation & Updates",
    "system.checkUpdateBtn": "Check for Updates",
    "system.kv.version": "LOA Version",
    "system.kv.runtime": "Runtime",
    "system.kv.daemonEndpoint": "Daemon Endpoint",
    "system.kv.mcpHttp": "Streamable HTTP MCP",
    "system.kv.installMethod": "Install Method",
    "system.kv.upgradeCommand": "Upgrade Command",
    "system.kv.launchAgent": "macOS LaunchAgent",
    "system.kv.launchAgentInstalled": "Installed ({path})",
    "system.kv.launchAgentNotInstalled": "Not installed (`loa daemon install-service`)",
    "system.kv.uptime": "Daemon Uptime",
    "system.kv.uptimeValue": "{sec}s (pid {pid})",

    "dialog.secret.title": "Store Secret in macOS Keychain",
    "dialog.secret.descHtml":
      "Secrets are stored securely in macOS Keychain and never written to <code>config.yaml</code>.",
    "dialog.secret.accountHtml": "Account Name (e.g. <code>minimax-token-plan</code>)",
    "dialog.secret.service": "Keychain Service",
    "dialog.secret.value": "API Key / Token",
    "dialog.secret.submit": "Save to Keychain",

    "dialog.sub.addTitle": "Add Subscription",
    "dialog.sub.editTitle": "Edit Subscription: {id}",
    "dialog.sub.id": "Subscription ID",
    "dialog.sub.displayName": "Display Name",
    "dialog.sub.displayNamePlaceholder": "My Coding Plan",
    "dialog.sub.providerType": "Provider Type",
    "dialog.sub.secretRef": "Secret Reference",
    "dialog.sub.endpointOpenai": "OpenAI Endpoint (optional)",
    "dialog.sub.endpointAnthropic": "Anthropic Endpoint (optional)",
    "dialog.sub.endpointImageGen": "Image Gen Endpoint (optional)",
    "dialog.sub.quotaSource": "Quota Source",
    "dialog.sub.modelsJson": "Models JSON Array",
    "dialog.sub.submit": "Save Subscription",

    "dialog.switch.title": "Apply Static Profile",
    "dialog.switch.titleForTool": "Apply Static Profile: {tool}",
    "dialog.switch.desc":
      "LOA backs up your existing CLI config automatically so you can restore it anytime.",
    "dialog.switch.subscription": "Subscription",
    "dialog.switch.model": "Model",
    "dialog.switch.mode": "Routing Mode",
    "dialog.switch.modeGateway":
      "Gateway Proxy (Recommended — keeps API keys in Keychain + tracks usage)",
    "dialog.switch.modeDirect":
      "Direct Upstream (works without daemon, writes resolved key to CLI config)",
    "dialog.switch.submit": "Apply Profile",

    "dialog.log.title": "Agent Run Log",
    "dialog.log.titleForRun": "Run Log: {runId}",

    "toast.quotasRefreshed": "Live official quotas refreshed.",
    "toast.secretStored": "Stored secret in Keychain: {secretRef}",
    "toast.subSaved": 'Saved subscription "{id}".',
    "toast.subEnabled": "{id} is now enabled.",
    "toast.subDisabled": "{id} is now disabled.",
    "toast.subDeleted": 'Deleted subscription "{id}".',
    "toast.profileRestored": 'Restored original config for "{tool}".',
    "toast.profileAppliedWarning": "Applied to {tool}. Note: {warning}",
    "toast.profileApplied": "Static profile applied to {tool}.",
    "toast.primarySynced": "Synced LOA into {target} ({transport}).",
    "toast.updateAvailable": "New version v{version} available! Run: {cmd}",
    "toast.updateNote": "Update check note: {error}",
    "toast.upToDate": "LOA v{version} is up to date.",
    "toast.cliInstalled": "Installed `loa` CLI at {path}",
    "toast.autostartEnabled": "Launch at Login enabled.",
    "toast.autostartDisabled": "Launch at Login disabled.",
    "toast.checkingDesktopUpdate": "Checking GitHub Releases for desktop updates...",
    "toast.desktopUpdateReady": "Update v{version} ready! Re-click or restart to apply.",
    "toast.desktopUpToDate": "LOA Desktop is up to date.",
    "toast.waitingDaemon": "Waiting for LOA daemon (127.0.0.1:4318)...",
    "error.tauriOnly": "Native Tauri IPC is only available inside the LOA Desktop app.",
  },

  "zh-CN": {
    "app.title": "LOA — 本地 AI 资产控制平面",
    "lang.label": "语言",
    "nav.ariaLabel": "控制平面导航",
    "nav.overview": "概览与配额",
    "nav.subscriptions": "订阅管理",
    "nav.routing": "路由实验室",
    "nav.tools": "工具与切换",
    "nav.runs": "运行与账本",
    "nav.system": "主工具与系统",

    "daemon.online": "守护进程在线",
    "daemon.offline": "守护进程离线",
    "daemon.meta": "{host} · pid {pid}",

    "section.overview.title": "概览与配额",
    "section.overview.subtitle": "实时查看订阅配额、本地网关流量及当前活跃的 AI 资产。",
    "section.subscriptions.title": "订阅与凭证管理",
    "section.subscriptions.subtitle":
      "统一管理订阅、模型及 macOS 钥匙串密钥，无需明文保存 API Key。",
    "section.routing.title": "智能路由实验室",
    "section.routing.subtitle": "模拟配额感知自动路由、协议转换及故障转移顺序。",
    "section.tools.title": "本地工具与静态切换",
    "section.tools.subtitle":
      "检测已安装的 CLI 工具，并绑定静态配置文件（cc-switch），支持自动备份与恢复。",
    "section.runs.title": "运行记录与用量账本",
    "section.runs.subtitle": "浏览基于 SQLite 的 CLI 代理执行历史、变更文件与网关流量明细。",
    "section.system.title": "主工具与系统",
    "section.system.subtitle": "一键挂载 Meta-MCP 到主力工具，并查看守护进程与更新状态。",

    "actions.refresh": "刷新",
    "actions.liveQuotaSync": "同步实时配额",
    "actions.viewAllRuns": "查看全部运行",
    "actions.cancel": "取消",
    "actions.close": "关闭",
    "actions.edit": "编辑",
    "actions.delete": "删除",
    "actions.enable": "启用",
    "actions.disable": "禁用",
    "actions.log": "日志",
    "actions.viewLog": "查看日志",

    "overview.quotaHealth": "订阅配额健康度",
    "overview.quotaHealthNote": "官方精确 API/CLI 配额窗口与本地 SQLite 账本",
    "overview.recentRuns": "最近代理运行",
    "overview.recentRunsCaption": "最近委派的 CLI 代理运行记录",
    "overview.kpi.totalRequests": "总请求数",
    "overview.kpi.totalRequestsSub": "{ok} 成功 · {err} 失败",
    "overview.kpi.totalTokens": "总 Token 数",
    "overview.kpi.totalTokensSub": "输入 {input} / 输出 {output}",
    "overview.kpi.generatedImages": "生成图片数",
    "overview.kpi.generatedImagesSub": "直连多模态产物",
    "overview.kpi.localCliTools": "本地 CLI 工具",
    "overview.kpi.localCliToolsSub": "{count} 个静态切换已生效",

    "quota.apiExact": "官方精确",
    "quota.localEstimated": "本地估算",
    "quota.resetsInHours": " · {value} 小时后重置",
    "quota.resetsInDays": " · {value} 天后重置",
    "quota.pctLeft": "剩余 {pct}%",
    "quota.cycleFallback": "周期：{cycle}（本地账本统计）",
    "quota.localUsage":
      "本地用量：<strong>{reqs}</strong> 次请求 · <strong>{tokens}</strong> tokens · <strong>{imgs}</strong> 张图",

    "table.runId": "运行 ID",
    "table.time": "时间",
    "table.tool": "工具",
    "table.subModel": "订阅 / 模型",
    "table.status": "状态",
    "table.changedFiles": "变更文件",
    "table.tokens": "Tokens",
    "table.duration": "耗时",
    "table.action": "操作",
    "table.log": "日志",
    "table.kind": "类型",
    "table.subscription": "订阅",
    "table.model": "模型",
    "table.protocol": "协议",
    "table.tokensImgs": "Tokens / 图片",
    "table.latency": "延迟",
    "table.emptyRuns": "暂无代理运行记录。",
    "table.emptyUsage": "暂无用量记录。",
    "table.imgSuffix": " · {count} 张图",

    "status.succeeded": "成功",
    "status.failed": "失败",
    "status.timed_out": "超时",
    "status.ok": "正常",
    "status.error": "错误",

    "subs.heading": "已配置的订阅与模型",
    "subs.storeSecret": "存入钥匙串密钥",
    "subs.addBtn": "+ 添加订阅",
    "subs.empty": "暂未配置任何订阅。",
    "subs.badge.disabled": "已禁用",
    "subs.badge.secretReady": "密钥就绪",
    "subs.badge.missingSecret": "缺少密钥",
    "subs.secretRefLabel": "密钥引用：",
    "subs.quotaLabel": "配额来源：",

    "routing.heading": "配额感知路由模拟器",
    "routing.descriptionHtml":
      '预览 <code>subscription: "auto"</code> 如何为候选方案评分并排序自动故障转移。',
    "routing.capability": "能力类型",
    "routing.cap.coding": "编程 (coding)",
    "routing.cap.text": "文本 (text)",
    "routing.cap.image_gen": "图像生成 (image_gen)",
    "routing.cap.web_search": "联网搜索 (web_search)",
    "routing.cap.video_gen": "视频生成 (video_gen)",
    "routing.cliTool": "CLI 工具（协议适配）",
    "routing.toolAny": "（直连模型 / 不限）",
    "routing.bypassCache": "跳过配额缓存",
    "routing.evaluateBtn": "评估路由",
    "routing.selectedPrimary": "首选主路由",
    "routing.failover": "备选 #{index}",
    "routing.protoTranslated": "{client} → {upstream}（协议转换）",
    "routing.protoDirect": "{client}（直通）",
    "routing.direct": "直通",
    "routing.protocolMeta": "{subId} · 协议：{proto}",
    "routing.score": "评分 {score}",
    "routing.noRoute": "无可用路由",

    "tools.heading": "本地 CLI 工具与静态配置切换",
    "tools.note": "将订阅绑定至交互式 CLI 配置，并自动备份与一键还原",
    "tools.badge.installed": "已安装",
    "tools.badge.notFound": "未找到",
    "tools.activeProfile": "静态配置生效中（{mode}）",
    "tools.protocolLine": "协议：{client} → {upstream}",
    "tools.targetLine": "目标路径：{path}",
    "tools.noOverride": "未应用静态覆盖（保持原生配置）。",
    "tools.binaryLabel": "可执行文件：",
    "tools.notDetected": "未检测到",
    "tools.protocolsLabel": "支持协议：",
    "tools.changeProfile": "更换静态配置",
    "tools.applyProfile": "应用静态配置",
    "tools.restoreOriginal": "恢复原配置",

    "runs.heading": "代理运行历史（SQLite WAL）",
    "runs.allRunsCaption": "完整委派 CLI 代理运行历史",
    "runs.usageHeading": "最近网关与直连用量记录",
    "runs.usageCaption": "最近网关代理与直连模型的用量账本条目",

    "system.desktopHeading": "LOA macOS 桌面端控制",
    "system.tauriBadge": "Tauri 原生",
    "system.desktopDescHtml":
      "管理内置 <code>loa</code> CLI 命令、开机自启以及桌面应用内更新。",
    "system.installCliHtml": "安装 <code>loa</code> CLI 到 PATH",
    "system.autostartLoading": "开机自启：...",
    "system.autostartOn": "开机自启：开启",
    "system.autostartOff": "开机自启：关闭",
    "system.autostartUnavailable": "开机自启：不可用",
    "system.openLoaHome": "在访达中打开 ~/.loa",
    "system.checkDesktopUpdate": "检查桌面端更新",
    "system.desktopStatusOutput": "内置 CLI：{cliPath}\nSidecar 模式：{mode}",

    "system.primaryHeading": "主力工具赋能（一键同步）",
    "system.primaryDesc":
      "将 LOA Meta-MCP 注册到你常用的主力 IDE/CLI，不会破坏现有 MCP 配置（自动创建备份）。",
    "system.primaryTool": "主力工具",
    "system.target.antigravity": "Antigravity（MCP + 动态 Skill）",
    "system.target.claudeCode": "Claude Code（~/.claude.json）",
    "system.target.cursor": "Cursor（~/.cursor/mcp.json）",
    "system.target.claudeDesktop": "Claude Desktop",
    "system.mcpTransport": "MCP 传输方式",
    "system.transport.stdio": "stdio（免守护进程，自动托管）",
    "system.transport.http": "Streamable HTTP（共享守护进程 /mcp）",
    "system.syncPrimaryBtn": "同步主力工具",

    "system.infoHeading": "系统、安装与更新",
    "system.checkUpdateBtn": "检查更新",
    "system.kv.version": "LOA 版本",
    "system.kv.runtime": "运行环境",
    "system.kv.daemonEndpoint": "守护进程地址",
    "system.kv.mcpHttp": "Streamable HTTP MCP",
    "system.kv.installMethod": "安装方式",
    "system.kv.upgradeCommand": "升级命令",
    "system.kv.launchAgent": "macOS LaunchAgent",
    "system.kv.launchAgentInstalled": "已安装（{path}）",
    "system.kv.launchAgentNotInstalled": "未安装（可运行 `loa daemon install-service`）",
    "system.kv.uptime": "守护进程运行时间",
    "system.kv.uptimeValue": "{sec} 秒（pid {pid}）",

    "dialog.secret.title": "将密钥存入 macOS 钥匙串",
    "dialog.secret.descHtml":
      "密钥将安全保存在 macOS 钥匙串中，绝不会写入 <code>config.yaml</code>。",
    "dialog.secret.accountHtml": "账户名（例如 <code>minimax-token-plan</code>）",
    "dialog.secret.service": "钥匙串服务名",
    "dialog.secret.value": "API Key / Token",
    "dialog.secret.submit": "保存到钥匙串",

    "dialog.sub.addTitle": "添加订阅",
    "dialog.sub.editTitle": "编辑订阅：{id}",
    "dialog.sub.id": "订阅 ID",
    "dialog.sub.displayName": "显示名称",
    "dialog.sub.displayNamePlaceholder": "我的编程套餐",
    "dialog.sub.providerType": "提供商类型",
    "dialog.sub.secretRef": "密钥引用",
    "dialog.sub.endpointOpenai": "OpenAI 端点（可选）",
    "dialog.sub.endpointAnthropic": "Anthropic 端点（可选）",
    "dialog.sub.endpointImageGen": "图像生成端点（可选）",
    "dialog.sub.quotaSource": "配额来源",
    "dialog.sub.modelsJson": "模型 JSON 数组",
    "dialog.sub.submit": "保存订阅",

    "dialog.switch.title": "应用静态配置",
    "dialog.switch.titleForTool": "应用静态配置：{tool}",
    "dialog.switch.desc": "LOA 会自动备份现有 CLI 配置文件，随时可一键恢复原状。",
    "dialog.switch.subscription": "订阅",
    "dialog.switch.model": "模型",
    "dialog.switch.mode": "路由模式",
    "dialog.switch.modeGateway": "网关代理（推荐 — 密钥保留在钥匙串中并统计用量）",
    "dialog.switch.modeDirect": "直连上游（无需守护进程，将解析后的密钥写入 CLI 配置）",
    "dialog.switch.submit": "应用配置",

    "dialog.log.title": "代理运行日志",
    "dialog.log.titleForRun": "运行日志：{runId}",

    "toast.quotasRefreshed": "已刷新官方实时配额。",
    "toast.secretStored": "密钥已存入钥匙串：{secretRef}",
    "toast.subSaved": "已保存订阅“{id}”。",
    "toast.subEnabled": "已启用 {id}。",
    "toast.subDisabled": "已禁用 {id}。",
    "toast.subDeleted": "已删除订阅“{id}”。",
    "toast.profileRestored": "已恢复“{tool}”的原始配置。",
    "toast.profileAppliedWarning": "已应用到 {tool}。提示：{warning}",
    "toast.profileApplied": "已将静态配置应用到 {tool}。",
    "toast.primarySynced": "已将 LOA 同步到 {target}（{transport}）。",
    "toast.updateAvailable": "发现新版本 v{version}！请运行：{cmd}",
    "toast.updateNote": "更新检查提示：{error}",
    "toast.upToDate": "LOA v{version} 已是最新版本。",
    "toast.cliInstalled": "已将 `loa` CLI 安装至 {path}",
    "toast.autostartEnabled": "已开启开机自启。",
    "toast.autostartDisabled": "已关闭开机自启。",
    "toast.checkingDesktopUpdate": "正在检查 GitHub Releases 桌面端更新...",
    "toast.desktopUpdateReady": "更新 v{version} 已就绪！请重新点击或重启应用以生效。",
    "toast.desktopUpToDate": "LOA 桌面端已是最新版本。",
    "toast.waitingDaemon": "正在等待 LOA 守护进程（127.0.0.1:4318）...",
    "error.tauriOnly": "原生 Tauri IPC 仅在 LOA 桌面端应用中可用。",
  },

  "zh-TW": {
    "app.title": "LOA — 本地 AI 資產控制平面",
    "lang.label": "語言",
    "nav.ariaLabel": "控制平面導覽",
    "nav.overview": "概覽與配額",
    "nav.subscriptions": "訂閱管理",
    "nav.routing": "路由實驗室",
    "nav.tools": "工具與切換",
    "nav.runs": "執行與帳本",
    "nav.system": "主工具與系統",

    "daemon.online": "守護行程在線",
    "daemon.offline": "守護行程離線",
    "daemon.meta": "{host} · pid {pid}",

    "section.overview.title": "概覽與配額",
    "section.overview.subtitle": "即時檢視訂閱配額、本地閘道流量與目前啟用的 AI 資產。",
    "section.subscriptions.title": "訂閱與憑證管理",
    "section.subscriptions.subtitle":
      "統一管理訂閱、模型與 macOS 鑰匙圈密鑰，無須以明文儲存 API Key。",
    "section.routing.title": "智慧路由實驗室",
    "section.routing.subtitle": "模擬配額感知自動路由、協定轉換與容錯移轉順序。",
    "section.tools.title": "本地工具與靜態切換",
    "section.tools.subtitle":
      "偵測已安裝的 CLI 工具，並繫結靜態設定檔（cc-switch），支援自動備份與還原。",
    "section.runs.title": "執行紀錄與用量帳本",
    "section.runs.subtitle": "瀏覽基於 SQLite 的 CLI 代理執行歷程、變更檔案與閘道流量明細。",
    "section.system.title": "主工具與系統",
    "section.system.subtitle": "一鍵掛載 Meta-MCP 至主力工具，並檢視守護行程與更新狀態。",

    "actions.refresh": "重新整理",
    "actions.liveQuotaSync": "同步即時配額",
    "actions.viewAllRuns": "檢視全部執行",
    "actions.cancel": "取消",
    "actions.close": "關閉",
    "actions.edit": "編輯",
    "actions.delete": "刪除",
    "actions.enable": "啟用",
    "actions.disable": "停用",
    "actions.log": "日誌",
    "actions.viewLog": "檢視日誌",

    "overview.quotaHealth": "訂閱配額健康度",
    "overview.quotaHealthNote": "官方精確 API/CLI 配額視窗與本地 SQLite 帳本",
    "overview.recentRuns": "最近代理執行",
    "overview.recentRunsCaption": "最近委派的 CLI 代理執行紀錄",
    "overview.kpi.totalRequests": "總請求數",
    "overview.kpi.totalRequestsSub": "{ok} 成功 · {err} 失敗",
    "overview.kpi.totalTokens": "總 Token 數",
    "overview.kpi.totalTokensSub": "輸入 {input} / 輸出 {output}",
    "overview.kpi.generatedImages": "生成圖片數",
    "overview.kpi.generatedImagesSub": "直連多模態產物",
    "overview.kpi.localCliTools": "本地 CLI 工具",
    "overview.kpi.localCliToolsSub": "{count} 個靜態切換已生效",

    "quota.apiExact": "官方精確",
    "quota.localEstimated": "本地估算",
    "quota.resetsInHours": " · {value} 小時後重設",
    "quota.resetsInDays": " · {value} 天後重設",
    "quota.pctLeft": "剩餘 {pct}%",
    "quota.cycleFallback": "週期：{cycle}（本地帳本統計）",
    "quota.localUsage":
      "本地用量：<strong>{reqs}</strong> 次請求 · <strong>{tokens}</strong> tokens · <strong>{imgs}</strong> 張圖",

    "table.runId": "執行 ID",
    "table.time": "時間",
    "table.tool": "工具",
    "table.subModel": "訂閱 / 模型",
    "table.status": "狀態",
    "table.changedFiles": "變更檔案",
    "table.tokens": "Tokens",
    "table.duration": "耗時",
    "table.action": "操作",
    "table.log": "日誌",
    "table.kind": "類型",
    "table.subscription": "訂閱",
    "table.model": "模型",
    "table.protocol": "協定",
    "table.tokensImgs": "Tokens / 圖片",
    "table.latency": "延遲",
    "table.emptyRuns": "尚無代理執行紀錄。",
    "table.emptyUsage": "尚無用量紀錄。",
    "table.imgSuffix": " · {count} 張圖",

    "status.succeeded": "成功",
    "status.failed": "失敗",
    "status.timed_out": "逾時",
    "status.ok": "正常",
    "status.error": "錯誤",

    "subs.heading": "已設定的訂閱與模型",
    "subs.storeSecret": "存入鑰匙圈密鑰",
    "subs.addBtn": "+ 新增訂閱",
    "subs.empty": "尚未設定任何訂閱。",
    "subs.badge.disabled": "已停用",
    "subs.badge.secretReady": "密鑰就緒",
    "subs.badge.missingSecret": "缺少密鑰",
    "subs.secretRefLabel": "密鑰參照：",
    "subs.quotaLabel": "配額來源：",

    "routing.heading": "配額感知路由模擬器",
    "routing.descriptionHtml":
      '預覽 <code>subscription: "auto"</code> 如何為候選方案評分並排序自動容錯移轉。',
    "routing.capability": "能力類型",
    "routing.cap.coding": "程式設計 (coding)",
    "routing.cap.text": "文字 (text)",
    "routing.cap.image_gen": "影像生成 (image_gen)",
    "routing.cap.web_search": "聯網搜尋 (web_search)",
    "routing.cap.video_gen": "影片生成 (video_gen)",
    "routing.cliTool": "CLI 工具（協定適配）",
    "routing.toolAny": "（直連模型 / 不限）",
    "routing.bypassCache": "略過配額快取",
    "routing.evaluateBtn": "評估路由",
    "routing.selectedPrimary": "首選主路由",
    "routing.failover": "備援 #{index}",
    "routing.protoTranslated": "{client} → {upstream}（協定轉換）",
    "routing.protoDirect": "{client}（直通）",
    "routing.direct": "直通",
    "routing.protocolMeta": "{subId} · 協定：{proto}",
    "routing.score": "評分 {score}",
    "routing.noRoute": "無可用路由",

    "tools.heading": "本地 CLI 工具與靜態設定切換",
    "tools.note": "將訂閱繫結至互動式 CLI 設定檔，並自動備份與一鍵還原",
    "tools.badge.installed": "已安裝",
    "tools.badge.notFound": "未找到",
    "tools.activeProfile": "靜態設定生效中（{mode}）",
    "tools.protocolLine": "協定：{client} → {upstream}",
    "tools.targetLine": "目標路徑：{path}",
    "tools.noOverride": "未套用靜態覆寫（維持原生設定）。",
    "tools.binaryLabel": "執行檔：",
    "tools.notDetected": "未偵測到",
    "tools.protocolsLabel": "支援協定：",
    "tools.changeProfile": "變更靜態設定",
    "tools.applyProfile": "套用靜態設定",
    "tools.restoreOriginal": "還原原設定",

    "runs.heading": "代理執行歷程（SQLite WAL）",
    "runs.allRunsCaption": "完整委派 CLI 代理執行歷程",
    "runs.usageHeading": "最近閘道與直連用量紀錄",
    "runs.usageCaption": "最近閘道代理與直連模型的用量帳本項目",

    "system.desktopHeading": "LOA macOS 桌面端控制",
    "system.tauriBadge": "Tauri 原生",
    "system.desktopDescHtml":
      "管理內建 <code>loa</code> CLI 指令、開機自動啟動與桌面應用程式內更新。",
    "system.installCliHtml": "安裝 <code>loa</code> CLI 至 PATH",
    "system.autostartLoading": "開機自動啟動：...",
    "system.autostartOn": "開機自動啟動：開啟",
    "system.autostartOff": "開機自動啟動：關閉",
    "system.autostartUnavailable": "開機自動啟動：不可用",
    "system.openLoaHome": "在 Finder 中開啟 ~/.loa",
    "system.checkDesktopUpdate": "檢查桌面端更新",
    "system.desktopStatusOutput": "內建 CLI：{cliPath}\nSidecar 模式：{mode}",

    "system.primaryHeading": "主力工具賦能（一鍵同步）",
    "system.primaryDesc":
      "將 LOA Meta-MCP 註冊至您常用的主力 IDE/CLI，不會破壞現有 MCP 設定（自動建立備份）。",
    "system.primaryTool": "主力工具",
    "system.target.antigravity": "Antigravity（MCP + 動態 Skill）",
    "system.target.claudeCode": "Claude Code（~/.claude.json）",
    "system.target.cursor": "Cursor（~/.cursor/mcp.json）",
    "system.target.claudeDesktop": "Claude Desktop",
    "system.mcpTransport": "MCP 傳輸方式",
    "system.transport.stdio": "stdio（免守護行程，自動託管）",
    "system.transport.http": "Streamable HTTP（共用守護行程 /mcp）",
    "system.syncPrimaryBtn": "同步主力工具",

    "system.infoHeading": "系統、安裝與更新",
    "system.checkUpdateBtn": "檢查更新",
    "system.kv.version": "LOA 版本",
    "system.kv.runtime": "執行環境",
    "system.kv.daemonEndpoint": "守護行程位址",
    "system.kv.mcpHttp": "Streamable HTTP MCP",
    "system.kv.installMethod": "安裝方式",
    "system.kv.upgradeCommand": "升級指令",
    "system.kv.launchAgent": "macOS LaunchAgent",
    "system.kv.launchAgentInstalled": "已安裝（{path}）",
    "system.kv.launchAgentNotInstalled": "未安裝（可執行 `loa daemon install-service`）",
    "system.kv.uptime": "守護行程執行時間",
    "system.kv.uptimeValue": "{sec} 秒（pid {pid}）",

    "dialog.secret.title": "將密鑰存入 macOS 鑰匙圈",
    "dialog.secret.descHtml":
      "密鑰將安全儲存於 macOS 鑰匙圈中，絕不會寫入 <code>config.yaml</code>。",
    "dialog.secret.accountHtml": "帳戶名稱（例如 <code>minimax-token-plan</code>）",
    "dialog.secret.service": "鑰匙圈服務名稱",
    "dialog.secret.value": "API Key / Token",
    "dialog.secret.submit": "儲存至鑰匙圈",

    "dialog.sub.addTitle": "新增訂閱",
    "dialog.sub.editTitle": "編輯訂閱：{id}",
    "dialog.sub.id": "訂閱 ID",
    "dialog.sub.displayName": "顯示名稱",
    "dialog.sub.displayNamePlaceholder": "我的程式設計方案",
    "dialog.sub.providerType": "供應商類型",
    "dialog.sub.secretRef": "密鑰參照",
    "dialog.sub.endpointOpenai": "OpenAI 端點（選填）",
    "dialog.sub.endpointAnthropic": "Anthropic 端點（選填）",
    "dialog.sub.endpointImageGen": "影像生成端點（選填）",
    "dialog.sub.quotaSource": "配額來源",
    "dialog.sub.modelsJson": "模型 JSON 陣列",
    "dialog.sub.submit": "儲存訂閱",

    "dialog.switch.title": "套用靜態設定",
    "dialog.switch.titleForTool": "套用靜態設定：{tool}",
    "dialog.switch.desc": "LOA 會自動備份現有 CLI 設定檔，隨時可一鍵還原。",
    "dialog.switch.subscription": "訂閱",
    "dialog.switch.model": "模型",
    "dialog.switch.mode": "路由模式",
    "dialog.switch.modeGateway": "閘道代理（推薦 — 密鑰保留於鑰匙圈並統計用量）",
    "dialog.switch.modeDirect": "直連上游（無須守護行程，將解析後的密鑰寫入 CLI 設定檔）",
    "dialog.switch.submit": "套用設定",

    "dialog.log.title": "代理執行日誌",
    "dialog.log.titleForRun": "執行日誌：{runId}",

    "toast.quotasRefreshed": "已重新整理官方即時配額。",
    "toast.secretStored": "密鑰已存入鑰匙圈：{secretRef}",
    "toast.subSaved": "已儲存訂閱「{id}」。",
    "toast.subEnabled": "已啟用 {id}。",
    "toast.subDisabled": "已停用 {id}。",
    "toast.subDeleted": "已刪除訂閱「{id}」。",
    "toast.profileRestored": "已還原「{tool}」的原始設定。",
    "toast.profileAppliedWarning": "已套用至 {tool}。提示：{warning}",
    "toast.profileApplied": "已將靜態設定套用至 {tool}。",
    "toast.primarySynced": "已將 LOA 同步至 {target}（{transport}）。",
    "toast.updateAvailable": "發現新版本 v{version}！請執行：{cmd}",
    "toast.updateNote": "更新檢查提示：{error}",
    "toast.upToDate": "LOA v{version} 已是最新版本。",
    "toast.cliInstalled": "已將 `loa` CLI 安裝至 {path}",
    "toast.autostartEnabled": "已開啟開機自動啟動。",
    "toast.autostartDisabled": "已關閉開機自動啟動。",
    "toast.checkingDesktopUpdate": "正在檢查 GitHub Releases 桌面端更新...",
    "toast.desktopUpdateReady": "更新 v{version} 已就緒！請重新點擊或重新啟動應用程式以套用。",
    "toast.desktopUpToDate": "LOA 桌面端已是最新版本。",
    "toast.waitingDaemon": "正在等待 LOA 守護行程（127.0.0.1:4318）...",
    "error.tauriOnly": "原生 Tauri IPC 僅在 LOA 桌面端應用程式中可用。",
  },
};

const LOCALE_MAP = new Map([
  ["en", "en"],
  ["en-us", "en"],
  ["en-gb", "en"],
  ["zh-cn", "zh-CN"],
  ["zh-hans", "zh-CN"],
  ["zh-sg", "zh-CN"],
  ["zh-tw", "zh-TW"],
  ["zh-hant", "zh-TW"],
  ["zh-hk", "zh-TW"],
  ["zh-mo", "zh-TW"],
]);

let currentLocale = DEFAULT_LOCALE;
const listeners = new Set();

export function normalizeLocale(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (Object.prototype.hasOwnProperty.call(MESSAGES, trimmed)) {
    return trimmed;
  }
  return LOCALE_MAP.get(trimmed.toLowerCase()) ?? null;
}

export function loadSavedLocale(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return DEFAULT_LOCALE;
  try {
    const saved = storage.getItem(STORAGE_KEY);
    return normalizeLocale(saved) ?? DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function getLocale() {
  return currentLocale;
}

export function getIntlLocale(locale = currentLocale) {
  const entry = SUPPORTED_LOCALES.find((item) => item.code === locale);
  return entry ? entry.intlLocale : "en-US";
}

export function t(key, params = null, locale = currentLocale) {
  const catalog = MESSAGES[locale] || MESSAGES[DEFAULT_LOCALE];
  const fallback = MESSAGES[DEFAULT_LOCALE];
  const template =
    (catalog && Object.prototype.hasOwnProperty.call(catalog, key) ? catalog[key] : undefined) ??
    (fallback && Object.prototype.hasOwnProperty.call(fallback, key) ? fallback[key] : undefined) ??
    key;
  if (!params) return template;
  return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  );
}

export function applyI18n(root = typeof document !== "undefined" ? document : null) {
  if (!root) return;
  if (typeof document !== "undefined" && root === document) {
    document.documentElement.lang = currentLocale;
    document.title = t("app.title");
  }

  for (const el of root.querySelectorAll("[data-i18n]")) {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll("[data-i18n-html]")) {
    const key = el.getAttribute("data-i18n-html");
    if (key) el.innerHTML = t(key);
  }
  for (const el of root.querySelectorAll("[data-i18n-placeholder]")) {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key));
  }
  for (const el of root.querySelectorAll("[data-i18n-aria-label]")) {
    const key = el.getAttribute("data-i18n-aria-label");
    if (key) el.setAttribute("aria-label", t(key));
  }
  for (const el of root.querySelectorAll("[data-i18n-title]")) {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.setAttribute("title", t(key));
  }
}

export function setLocale(
  locale,
  { persist = true, storage = typeof localStorage !== "undefined" ? localStorage : null } = {}
) {
  const next = normalizeLocale(locale) ?? DEFAULT_LOCALE;
  const changed = next !== currentLocale;
  currentLocale = next;
  if (persist && storage) {
    try {
      storage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }
  if (typeof document !== "undefined") {
    applyI18n(document);
    const select = document.getElementById("lang-select");
    if (select && select.value !== next) {
      select.value = next;
    }
  }
  if (changed) {
    for (const listener of listeners) {
      listener(next);
    }
  }
  return next;
}

export function onLocaleChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function initI18n(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  const initial = loadSavedLocale(storage);
  currentLocale = initial;
  if (typeof document !== "undefined") {
    applyI18n(document);
    const select = document.getElementById("lang-select");
    if (select) {
      select.value = initial;
    }
  }
  return initial;
}
