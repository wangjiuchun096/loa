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

    "nav.ariaLabel": "Main Navigation",
    "nav.home": "Home",
    "nav.plans": "Plans & Quotas",
    "nav.primary": "Primary Tools",
    "nav.cli": "CLI Tools",
    "nav.activity": "Activity",
    "nav.moreGroup": "Tools & System",
    "nav.routing": "Routing Test",
    "nav.settings": "Settings",

    "service.online": "Service Running",
    "service.offline": "Service Offline",
    "service.meta": "{host} · pid\u00a0{pid}",

    "section.home.title": "Home",
    "section.home.subtitle": "Your AI plans, remaining quotas, and recent activity at a glance.",
    "section.plans.title": "Plans & Quotas",
    "section.plans.subtitle": "Add AI plans, store API keys safely in Keychain, and monitor live balance.",
    "section.primary.title": "Primary Tools",
    "section.primary.subtitle": "Connect your main AI IDE or app so it can dispatch all your plans and tools.",
    "section.cli.title": "CLI Tools",
    "section.cli.subtitle": "Inspect local terminal agents and optionally set a default plan for direct CLI use.",
    "section.activity.title": "Activity",
    "section.activity.subtitle": "Browse delegated agent tasks, changed files, and model call usage.",
    "section.routing.title": "Routing Test",
    "section.routing.subtitle": "Preview how automatic plan & model selection ranks candidates and failovers.",
    "section.settings.title": "Settings",
    "section.settings.subtitle": "Language, startup preferences, service status, and updates.",

    "actions.refresh": "Refresh",
    "actions.syncQuotas": "Sync Live Quotas",
    "actions.managePlans": "Manage Plans",
    "actions.viewAllActivity": "View all activity",
    "actions.cancel": "Cancel",
    "actions.close": "Close",
    "actions.edit": "Edit",
    "actions.delete": "Remove",
    "actions.enable": "Enable",
    "actions.disable": "Pause",
    "actions.log": "Log",
    "actions.viewLog": "View Log",
    "actions.dismiss": "Hide guide",

    "home.onboardingTitle": "Quick Start ({done}/{total} completed)",
    "home.onboardingSubtitle": "Finish these steps to dispatch all your AI plans from one entry point.",
    "home.step1Title": "Set up a plan & API key",
    "home.step1DescReady": "{count} plan(s) ready with valid API keys.",
    "home.step1DescTodo": "Add your API key so LOA can connect and sync remaining quota.",
    "home.step1Action": "Set API Key",
    "home.step2Title": "Connect a Primary Tool",
    "home.step2DescReady": "{count} primary tool(s) connected to LOA.",
    "home.step2DescTodo": "Link Antigravity, Cursor, or Claude so your main app can call your plans.",
    "home.step2Action": "Connect Tool",
    "home.step3Title": "Verify local CLI tools",
    "home.step3DescReady": "{count} local CLI tool(s) detected and ready.",
    "home.step3DescTodo": "Check installed terminal agents or test automatic plan selection.",
    "home.step3Action": "View CLI Tools",
    "home.stepDone": "Done",

    "home.quotasHeading": "Plan Quotas & Health",
    "home.quotasDesc": "Official balance windows when available, with automatic local usage tracking.",
    "home.recentHeading": "Recent Tasks",
    "home.recentDesc": "Latest tasks executed by your local CLI agents.",
    "home.recentCaption": "Recent CLI task runs",
    "home.kpi.availablePlans": "Available Plans",
    "home.kpi.availablePlansSub": "Enabled and ready",
    "home.kpi.availablePlansSubPaused": "{total} total · {paused} paused",
    "home.kpi.cliTools": "CLI Tools",
    "home.kpi.cliToolsSubReady": "Installed locally",
    "home.kpi.cliToolsSubEmpty": "No local CLI detected",
    "home.kpi.primaryTool": "Primary Tool",
    "home.kpi.primaryToolNone": "Not Connected",
    "home.kpi.primaryToolNoneSub": "Connect in Primary Tools",
    "home.kpi.primaryToolConnectedSub": "Connected",
    "home.kpi.primaryToolMoreSub": "+{count} more connected",
    "home.kpi.totalCalls": "Total Calls",
    "home.kpi.totalCallsSub": "{ok} succeeded · {err} failed",

    "quota.apiExact": "Official Live Quota",
    "quota.localEstimated": "Local Tracking",
    "quota.resetsInHours": " · resets in {value}h",
    "quota.resetsInDays": " · resets in {value}d",
    "quota.pctLeft": "{pct}% left",
    "quota.cycleFallback": "Cycle: {cycle} (tracked locally)",
    "quota.localUsage": "Local usage: <strong>{reqs}</strong> calls · <strong>{tokens}</strong> tokens · <strong>{imgs}</strong> imgs",
    "quota.friendlyMissingKey": "API key not set yet. Add it to activate this plan and fetch live quota.",
    "quota.friendlyArkcli": "Live quota CLI (arkcli) is unavailable right now — using local usage tracking.",
    "quota.friendlyRemoteUnavailable": "Could not fetch official live quota right now — using local usage tracking.",
    "quota.techDetails": "Technical details",
    "quota.setKeyNow": "Set API Key",

    "plans.heading": "Your AI Plans",
    "plans.desc": "Manage plans, API keys, models, and live quota usage in one place. Keys are stored safely in macOS Keychain.",
    "plans.addBtn": "+ Add Plan",
    "plans.empty": "No plans configured yet. Click \"+ Add Plan\" to get started with a template.",
    "plans.badge.disabled": "Paused",
    "plans.badge.ready": "Ready",
    "plans.badge.missingKey": "Needs API Key",
    "plans.setKeyBtn": "Set API Key",
    "plans.updateKeyBtn": "Update Key",
    "plans.modelsCount": "{count} model(s)",

    "primary.bannerTitle": "Use LOA directly inside your favorite AI IDE or app",
    "primary.bannerDesc": "Connecting a primary tool lets it automatically discover and call all your configured plans, image/search models, and local CLI tools. Your existing tool settings are backed up automatically.",
    "primary.modeLabel": "Connection Mode",
    "primary.modeHelpAria": "How to choose between Auto-Managed and Shared Background Service",
    "primary.modeAuto": "Auto-Managed (Recommended)",
    "primary.modeAutoHelp": "Your primary tool starts and stops a dedicated local LOA process automatically. Works even when LOA is closed and offers the best compatibility.",
    "primary.modeShared": "Shared Background Service",
    "primary.modeSharedHelp": "All primary tools share one running LOA background service (127.0.0.1:4318). Uses fewer processes and picks up config changes instantly, but requires LOA to stay running.",
    "primary.modeChoiceTip": "Recommendation: Choose Auto-Managed for everyday zero-maintenance use; choose Shared Background Service if you keep LOA running across multiple IDEs.",
    "primary.statusConnected": "Connected",
    "primary.statusNotConnected": "Not Connected",
    "primary.skillReady": "Skill synced",
    "primary.modeTagStdio": "Auto-managed",
    "primary.modeTagHttp": "Shared service",
    "primary.configLabel": "Config:",
    "primary.connectBtn": "Connect",
    "primary.reconnectBtn": "Reconnect",
    "primary.disconnectBtn": "Disconnect",
    "primary.client.antigravity.name": "Antigravity",
    "primary.client.antigravity.desc": "Registers unified tool dispatch and generates a live asset skill automatically.",
    "primary.client.cursor.name": "Cursor",
    "primary.client.cursor.desc": "Adds LOA to ~/.cursor/mcp.json so Cursor Agent can call your plans and CLIs.",
    "primary.client.claude-code.name": "Claude Code",
    "primary.client.claude-code.desc": "Registers LOA inside ~/.claude.json so Claude Code can delegate tasks or generate images.",
    "primary.client.claude-desktop.name": "Claude Desktop",
    "primary.client.claude-desktop.desc": "Connects LOA to the macOS Claude Desktop app without touching other integrations.",

    "cli.bannerTitle": "Local command-line AI tools & terminal default plans",
    "cli.bannerDesc": "LOA can invoke these installed CLI tools on demand without altering their config. If you also run them directly in your terminal, you can bind a default plan below and restore the original config anytime.",
    "cli.badge.installed": "Installed",
    "cli.badge.notFound": "Not Installed",
    "cli.activeTitle": "Terminal Default Plan Active ({mode})",
    "cli.modeGateway": "Secure Local Proxy",
    "cli.modeDirect": "Direct Upstream",
    "cli.targetLine": "Config file: {path}",
    "cli.noOverride": "Using native configuration (no terminal override).",
    "cli.binaryLabel": "Path:",
    "cli.notDetected": "Not detected on this Mac",
    "cli.setPlanBtn": "Set Default Plan",
    "cli.changePlanBtn": "Change Plan",
    "cli.restoreBtn": "Restore Original",
    "cli.desc.opencode": "Open-source terminal coding agent supporting OpenAI & Anthropic protocols.",
    "cli.desc.kimi": "Kimi terminal coding CLI supporting OpenAI & Anthropic protocols.",
    "cli.desc.claude": "Anthropic Claude Code CLI (native Anthropic protocol, auto-translated when needed).",

    "activity.tabRuns": "Agent Tasks",
    "activity.tabUsage": "Model Calls",
    "activity.runsCaption": "CLI agent task history",
    "activity.usageCaption": "Model and gateway usage records",

    "table.taskId": "Task ID",
    "table.time": "Time",
    "table.tool": "Tool",
    "table.planModel": "Plan / Model",
    "table.status": "Status",
    "table.changedFiles": "Changed Files",
    "table.tokens": "Tokens",
    "table.duration": "Duration",
    "table.action": "Action",
    "table.log": "Log",
    "table.source": "Source",
    "table.plan": "Plan",
    "table.model": "Model",
    "table.usage": "Tokens / Output",
    "table.latency": "Latency",
    "table.emptyRuns": "No CLI agent tasks recorded yet.",
    "table.emptyUsage": "No model calls recorded yet.",
    "table.imgSuffix": " · {count} img",

    "source.agent_proxy": "Agent Task",
    "source.model_direct": "Direct Model",
    "source.static_proxy": "Terminal Proxy",

    "status.succeeded": "Succeeded",
    "status.failed": "Failed",
    "status.timed_out": "Timed Out",
    "status.ok": "OK",
    "status.error": "Error",

    "cap.coding": "Coding",
    "cap.text": "Chat & Text",
    "cap.image_gen": "Image Gen",
    "cap.web_search": "Web Search",
    "cap.video_gen": "Video Gen",

    "provider.openai_compatible": "OpenAI Compatible",
    "provider.anthropic_compatible": "Anthropic Compatible",
    "provider.minimax": "MiniMax",
    "provider.volcengine_ark": "Volcengine Ark",

    "quotaSource.local_ledger": "Local Usage Tracking",
    "quotaSource.minimax_token_plan_api": "MiniMax Official Quota API",
    "quotaSource.volc_arkcli": "Volcengine arkcli Quota",

    "routing.heading": "Auto-Selection Simulator",
    "routing.desc": "Pick a task type and optional CLI tool to preview which plan and model LOA selects first based on remaining quota and compatibility.",
    "routing.capability": "Task Type",
    "routing.cliTool": "Target CLI Tool",
    "routing.toolAny": "Direct Model Call (No CLI)",
    "routing.bypassCache": "Fetch fresh quota before testing",
    "routing.evaluateBtn": "Run Test",
    "routing.selectedPrimary": "Top Choice",
    "routing.failover": "Fallback #{index}",
    "routing.protoTranslated": "{client} → {upstream} (auto-translated)",
    "routing.protoDirect": "{client} (native)",
    "routing.direct": "Direct call",
    "routing.protocolMeta": "{subId} · {proto}",
    "routing.score": "Score {score}",
    "routing.noRoute": "No Available Plan",
    "routing.noRouteFriendly": "No ready plan matches this task type right now. Make sure at least one matching plan is enabled and has its API key set.",

    "settings.generalHeading": "General",
    "settings.generalDesc": "Customize display language, login startup, and local data access.",
    "settings.langTitle": "Language",
    "settings.langDesc": "Choose the display language for LOA.",
    "settings.autostartTitle": "Launch at Login",
    "settings.autostartDesc": "Start LOA automatically when you sign in to macOS.",
    "settings.autostartLoading": "Loading...",
    "settings.autostartOn": "Enabled",
    "settings.autostartOff": "Disabled",
    "settings.autostartUnavailable": "Unavailable",
    "settings.dataDirTitle": "Data Folder",
    "settings.dataDirDesc": "Open ~/.loa in Finder to inspect configs, backups, and logs.",
    "settings.openFolderBtn": "Open Folder",

    "settings.serviceHeading": "Service & Updates",
    "settings.serviceDesc": "Check local service health, current version, and software updates.",
    "settings.checkUpdateBtn": "Check for Updates",
    "settings.techDetailsSummary": "Technical Environment & Paths",
    "settings.kv.version": "Version",
    "settings.kv.status": "Service Status",
    "settings.kv.uptime": "Uptime",
    "settings.kv.uptimeValue": "{sec}s (pid {pid})",
    "settings.kv.runtime": "Runtime",
    "settings.kv.serviceUrl": "Local Address",
    "settings.kv.mcpHttp": "Shared MCP URL",
    "settings.kv.configPath": "Config File",
    "settings.kv.ledgerPath": "Usage Database",

    "dialog.secret.title": "Set API Key",
    "dialog.secret.titleForPlan": "Set API Key: {name}",
    "dialog.secret.desc": "Your API key is encrypted and stored in macOS Keychain — never saved in plain text.",
    "dialog.secret.value": "API Key / Token",
    "dialog.secret.advancedSummary": "Keychain storage location",
    "dialog.secret.account": "Account Name",
    "dialog.secret.service": "Service Name",
    "dialog.secret.submit": "Save Key",

    "dialog.plan.addTitle": "Add AI Plan",
    "dialog.plan.editTitle": "Edit Plan: {name}",
    "dialog.plan.presetsLabel": "Quick Templates",
    "dialog.plan.presetOpenai": "OpenAI Compatible",
    "dialog.plan.presetAnthropic": "Anthropic Compatible",
    "dialog.plan.displayName": "Plan Name",
    "dialog.plan.displayNamePlaceholder": "e.g. My Coding Plan",
    "dialog.plan.id": "Plan ID",
    "dialog.plan.providerType": "Provider Type",
    "dialog.plan.apiKey": "API Key (stored in Keychain)",
    "dialog.plan.apiKeyPlaceholderAdd": "Enter API key (required)",
    "dialog.plan.apiKeyPlaceholderEdit": "Leave blank to keep existing key",
    "dialog.plan.modelsLabel": "Available Models",
    "dialog.plan.addModel": "+ Add Model",
    "dialog.plan.switchToJson": "Edit as JSON",
    "dialog.plan.switchToVisual": "Visual Editor",
    "dialog.plan.modelId": "Model ID",
    "dialog.plan.modelAlias": "Alias (optional)",
    "dialog.plan.modelProtocol": "Protocol",
    "dialog.plan.modelContext": "Context",
    "dialog.plan.removeModel": "Remove",
    "dialog.plan.advancedSummary": "API Endpoints, Key Reference & Quota Source",
    "dialog.plan.endpointOpenai": "OpenAI Base URL",
    "dialog.plan.endpointAnthropic": "Anthropic Base URL",
    "dialog.plan.endpointImageGen": "Image Generation URL",
    "dialog.plan.secretRef": "Key Reference (auto-generated)",
    "dialog.plan.quotaSource": "Quota Tracking",
    "dialog.plan.submit": "Save Plan",

    "dialog.switch.title": "Set Terminal Default Plan",
    "dialog.switch.titleForTool": "Default Plan for {tool}",
    "dialog.switch.desc": "LOA automatically backs up your original CLI settings so you can restore them in one click.",
    "dialog.switch.plan": "Plan",
    "dialog.switch.model": "Model",
    "dialog.switch.mode": "Connection Mode",
    "dialog.switch.modeGateway": "Secure Local Proxy (Recommended — keeps API key in Keychain & tracks usage)",
    "dialog.switch.modeDirect": "Direct Upstream (works even when LOA is closed; writes key to tool config)",
    "dialog.switch.submit": "Apply Default Plan",
    "dialog.switch.noEnabledPlans": "No active plans available. Enable or add a plan first.",
    "dialog.switch.noCompatibleModels": "Selected plan has no coding or chat models.",

    "dialog.confirm.deletePlanTitle": "Remove Plan",
    "dialog.confirm.deletePlanDesc": "Remove plan \"{name}\"? This removes it from your config (your saved Keychain key is kept).",
    "dialog.confirm.confirmDelete": "Remove",

    "dialog.log.title": "Task Output Log",
    "dialog.log.titleForRun": "Task Log: {runId}",

    "toast.quotasRefreshed": "Live quotas synced.",
    "toast.secretStored": "API key saved securely to Keychain.",
    "toast.planSaved": "Saved plan \"{name}\".",
    "toast.planEnabled": "Enabled \"{name}\".",
    "toast.planDisabled": "Paused \"{name}\".",
    "toast.planDeleted": "Removed plan \"{name}\".",
    "toast.profileRestored": "Restored original config for \"{tool}\".",
    "toast.profileAppliedWarning": "Applied to {tool}. Note: {warning}",
    "toast.profileApplied": "Default plan applied to {tool}.",
    "toast.primarySynced": "Connected {target} successfully.",
    "toast.primaryReconnected": "Reconnected {target} successfully.",
    "toast.primaryDisconnected": "Disconnected {target}.",
    "toast.checkingUpdate": "Checking for updates...",
    "toast.updateAvailable": "New version v{version} is available.",
    "toast.updateInstalled": "Update v{version} ready. Restart LOA to apply.",
    "toast.updateNote": "Update check note: {error}",
    "toast.upToDate": "LOA v{version} is up to date.",
    "toast.autostartEnabled": "Launch at Login enabled.",
    "toast.autostartDisabled": "Launch at Login disabled.",
    "toast.waitingService": "Waiting for LOA background service (127.0.0.1:4318)...",

    "select.empty": "No options",

    "error.tauriOnly": "This action is only available in the LOA app.",
    "error.planAlreadyExists": "Plan ID \"{id}\" already exists. Use Edit to modify it.",
    "error.missingApiKey": "Please enter an API key for this plan.",
    "error.invalidModelsJson": "Please provide at least one valid model.",
    "error.missingEndpoint": "Please fill in at least one API endpoint (OpenAI, Anthropic, or Image URL).",
    "error.missingModelCap": "Model \"{id}\" needs at least one capability selected.",
  },

  "zh-CN": {
    "app.title": "LOA — 本地 AI 资产控制中心",
    "lang.label": "语言",

    "nav.ariaLabel": "主导航",
    "nav.home": "首页",
    "nav.plans": "套餐与额度",
    "nav.primary": "主力工具",
    "nav.cli": "终端工具",
    "nav.activity": "使用记录",
    "nav.moreGroup": "工具与系统",
    "nav.routing": "智能选路测试",
    "nav.settings": "系统设置",

    "service.online": "后台服务运行中",
    "service.offline": "后台服务未连接",
    "service.meta": "{host} · pid\u00a0{pid}",

    "section.home.title": "首页",
    "section.home.subtitle": "一屏掌握你的 AI 套餐余量、接入状态与近期使用情况。",
    "section.plans.title": "套餐与额度",
    "section.plans.subtitle": "统一管理你的 AI 套餐、钥匙串密钥、模型清单与实时余额。",
    "section.primary.title": "主力工具",
    "section.primary.subtitle": "连接你常用的主力 AI 软件，让它直接调用所有套餐与本机工具。",
    "section.cli.title": "终端工具",
    "section.cli.subtitle": "检测本机命令行 AI 工具，并可为终端交互一键指定默认套餐。",
    "section.activity.title": "使用记录",
    "section.activity.subtitle": "查看代理任务执行历史、改动文件及模型调用消耗明细。",
    "section.routing.title": "智能选路测试",
    "section.routing.subtitle": "模拟不同任务与终端工具下，系统如何按余量与兼容性自动挑选最优方案。",
    "section.settings.title": "系统设置",
    "section.settings.subtitle": "管理界面语言、启动偏好、服务状态与版本更新。",

    "actions.refresh": "刷新",
    "actions.syncQuotas": "同步实时额度",
    "actions.managePlans": "管理套餐",
    "actions.viewAllActivity": "查看全部记录",
    "actions.cancel": "取消",
    "actions.close": "关闭",
    "actions.edit": "编辑",
    "actions.delete": "移除",
    "actions.enable": "启用",
    "actions.disable": "暂停",
    "actions.log": "日志",
    "actions.viewLog": "查看日志",
    "actions.dismiss": "收起引导",

    "home.onboardingTitle": "快速上手（已完成 {done}/{total}）",
    "home.onboardingSubtitle": "完成下面几步，即可在主力工具中统一调用你购买的所有 AI 套餐。",
    "home.step1Title": "配置套餐密钥",
    "home.step1DescReady": "已有 {count} 个套餐密钥就绪，可正常使用。",
    "home.step1DescTodo": "填入你的 API Key（安全存于系统钥匙串），激活套餐并同步额度。",
    "home.step1Action": "去填入密钥",
    "home.step2Title": "连接主力工具",
    "home.step2DescReady": "已接入 {count} 个主力工具，可随时统一调度。",
    "home.step2DescTodo": "一键连接 Antigravity、Cursor 或 Claude，把全部能力装进你的主力软件。",
    "home.step2Action": "连接主力工具",
    "home.step3Title": "确认本机终端工具",
    "home.step3DescReady": "已检测到 {count} 个本机 CLI 工具可供调度。",
    "home.step3DescTodo": "查看本机已安装的终端工具，或按需绑定终端默认套餐。",
    "home.step3Action": "查看终端工具",
    "home.stepDone": "已完成",

    "home.quotasHeading": "套餐额度与健康状态",
    "home.quotasDesc": "优先展示官方实时余量窗口，无法直查时自动切换为本地用量统计。",
    "home.recentHeading": "最近任务",
    "home.recentDesc": "本机终端代理最近完成的任务记录。",
    "home.recentCaption": "最近终端代理任务记录",
    "home.kpi.availablePlans": "可用套餐",
    "home.kpi.availablePlansSub": "已启用套餐",
    "home.kpi.availablePlansSubPaused": "共 {total} 个 · {paused} 个已暂停",
    "home.kpi.cliTools": "终端工具",
    "home.kpi.cliToolsSubReady": "本机已安装可用",
    "home.kpi.cliToolsSubEmpty": "暂未检测到可用工具",
    "home.kpi.primaryTool": "当前主力工具",
    "home.kpi.primaryToolNone": "未接入",
    "home.kpi.primaryToolNoneSub": "前往「主力工具」一键接入",
    "home.kpi.primaryToolConnectedSub": "已接入",
    "home.kpi.primaryToolMoreSub": "另有 {count} 个已接入",
    "home.kpi.totalCalls": "累计调用次数",
    "home.kpi.totalCallsSub": "{ok} 成功 · {err} 失败",

    "quota.apiExact": "官方实时额度",
    "quota.localEstimated": "本地用量统计",
    "quota.resetsInHours": " · {value} 小时后重置",
    "quota.resetsInDays": " · {value} 天后重置",
    "quota.pctLeft": "剩余 {pct}%",
    "quota.cycleFallback": "统计周期：{cycle}（本地自动计次）",
    "quota.localUsage": "本地累计：<strong>{reqs}</strong> 次调用 · <strong>{tokens}</strong> tokens · <strong>{imgs}</strong> 张图",
    "quota.friendlyMissingKey": "尚未录入 API 密钥，填写后即可启用此套餐并获取实时额度。",
    "quota.friendlyArkcli": "当前环境暂无法调用火山额度查询工具（arkcli），已自动使用本地统计。",
    "quota.friendlyRemoteUnavailable": "暂未获取到官方实时余额，当前展示本地统计用量。",
    "quota.techDetails": "查看技术详情",
    "quota.setKeyNow": "立即设置密钥",

    "plans.heading": "我的 AI 套餐",
    "plans.desc": "在一个地方管理套餐、密钥、模型和额度。API 密钥加密保存在 macOS 钥匙串中，不写明文。",
    "plans.addBtn": "+ 添加套餐",
    "plans.empty": "暂未配置任何套餐，点击右上角「+ 添加套餐」即可通过模板快速创建。",
    "plans.badge.disabled": "已暂停",
    "plans.badge.ready": "已就绪",
    "plans.badge.missingKey": "待填密钥",
    "plans.setKeyBtn": "设置密钥",
    "plans.updateKeyBtn": "更新密钥",
    "plans.modelsCount": "{count} 个模型",

    "primary.bannerTitle": "把所有套餐与本机工具，直接装进你最顺手的主力软件",
    "primary.bannerDesc": "接入后，主力工具可直接自动发现并调用你的全部套餐、生图/搜索模型和终端代理。写入前会自动备份你原有的配置，绝不破坏已有插件。",
    "primary.modeLabel": "连接方式",
    "primary.modeHelpAria": "查看自动托管与共享后台服务的区别与选择建议",
    "primary.modeAuto": "自动托管（推荐）",
    "primary.modeAutoHelp": "由主力工具按需自动拉起并管理专属的 LOA 本地进程。即使完全退出 LOA 也能照常调用，对各客户端兼容性最好。",
    "primary.modeShared": "共享后台服务",
    "primary.modeSharedHelp": "多个主力工具通过本地端口（127.0.0.1:4318）共用同一个 LOA 后台服务。进程更少且配置变更即时生效，但需要保持 LOA 在后台运行。",
    "primary.modeChoiceTip": "选择建议：日常省心首选「自动托管」；如果习惯长期常驻 LOA 且同时使用多个 IDE，可选「共享后台服务」。",
    "primary.statusConnected": "已接入",
    "primary.statusNotConnected": "未接入",
    "primary.skillReady": "动态技能已同步",
    "primary.modeTagStdio": "自动托管",
    "primary.modeTagHttp": "共享服务",
    "primary.configLabel": "配置文件：",
    "primary.connectBtn": "一键接入",
    "primary.reconnectBtn": "重新接入",
    "primary.disconnectBtn": "取消接入",
    "primary.client.antigravity.name": "Antigravity",
    "primary.client.antigravity.desc": "自动注册统一调度服务并生成实时资产技能，开箱即用。",
    "primary.client.cursor.name": "Cursor",
    "primary.client.cursor.desc": "写入 ~/.cursor/mcp.json，让 Cursor Agent 直接调用你的多套餐与生图能力。",
    "primary.client.claude-code.name": "Claude Code",
    "primary.client.claude-code.desc": "写入 ~/.claude.json，让 Claude Code 具备跨套餐调度与多模态调用能力。",
    "primary.client.claude-desktop.name": "Claude Desktop",
    "primary.client.claude-desktop.desc": "接入 macOS 版 Claude 桌面端，不影响你现有的其他服务配置。",

    "cli.bannerTitle": "本机命令行 AI 工具与终端默认套餐",
    "cli.bannerDesc": "主力工具按次调用这些 CLI 时会自动隔离、不改原配置。如果你平时也会直接在终端里敲命令，可以在这里给它指定一个默认套餐，随时一键恢复原状。",
    "cli.badge.installed": "已安装",
    "cli.badge.notFound": "未安装",
    "cli.activeTitle": "已指定终端默认套餐（{mode}）",
    "cli.modeGateway": "安全本地代理",
    "cli.modeDirect": "直连上游",
    "cli.targetLine": "生效配置：{path}",
    "cli.noOverride": "当前保持工具原生配置（未做终端覆盖）。",
    "cli.binaryLabel": "程序路径：",
    "cli.notDetected": "本机未检测到此工具",
    "cli.setPlanBtn": "指定默认套餐",
    "cli.changePlanBtn": "更换套餐",
    "cli.restoreBtn": "恢复原配置",
    "cli.desc.opencode": "开源终端编程代理，原生兼容 OpenAI 与 Anthropic 接口。",
    "cli.desc.kimi": "Kimi 命令行编程工具，支持 OpenAI 与 Anthropic 协议。",
    "cli.desc.claude": "Anthropic 官方终端工具（自动支持跨协议套餐转发）。",

    "activity.tabRuns": "代理任务记录",
    "activity.tabUsage": "模型调用明细",
    "activity.runsCaption": "终端代理任务执行历史",
    "activity.usageCaption": "模型与代理调用消耗记录",

    "table.taskId": "任务编号",
    "table.time": "时间",
    "table.tool": "工具",
    "table.planModel": "套餐 / 模型",
    "table.status": "状态",
    "table.changedFiles": "改动文件",
    "table.tokens": "Token",
    "table.duration": "耗时",
    "table.action": "操作",
    "table.log": "日志",
    "table.source": "调用来源",
    "table.plan": "套餐",
    "table.model": "模型",
    "table.usage": "消耗 / 产物",
    "table.latency": "响应耗时",
    "table.emptyRuns": "暂无代理任务记录。",
    "table.emptyUsage": "暂无模型调用明细。",
    "table.imgSuffix": " · {count} 张图",

    "source.agent_proxy": "代理任务",
    "source.model_direct": "模型直连",
    "source.static_proxy": "终端代理",

    "status.succeeded": "成功",
    "status.failed": "失败",
    "status.timed_out": "超时",
    "status.ok": "正常",
    "status.error": "失败",

    "cap.coding": "编程开发",
    "cap.text": "文本对话",
    "cap.image_gen": "图片生成",
    "cap.web_search": "联网搜索",
    "cap.video_gen": "视频生成",

    "provider.openai_compatible": "OpenAI 兼容接口",
    "provider.anthropic_compatible": "Anthropic 兼容接口",
    "provider.minimax": "MiniMax",
    "provider.volcengine_ark": "火山引擎方舟",

    "quotaSource.local_ledger": "本地自动统计",
    "quotaSource.minimax_token_plan_api": "MiniMax 官方额度接口",
    "quotaSource.volc_arkcli": "火山引擎 arkcli 查询",

    "routing.heading": "自动选路模拟器",
    "routing.desc": "选择任务类型与目标终端工具，预览 LOA 在自动模式下会优先选中哪个套餐和模型，以及备选降级顺序。",
    "routing.capability": "任务类型",
    "routing.cliTool": "目标终端工具",
    "routing.toolAny": "模型直连（不经终端工具）",
    "routing.bypassCache": "测试前拉取最新额度",
    "routing.evaluateBtn": "开始测试",
    "routing.selectedPrimary": "优先推荐",
    "routing.failover": "备选 #{index}",
    "routing.protoTranslated": "{client} → {upstream}（自动协议转换）",
    "routing.protoDirect": "{client}（原生直通）",
    "routing.direct": "直连调用",
    "routing.protocolMeta": "{subId} · {proto}",
    "routing.score": "综合得分 {score}",
    "routing.noRoute": "暂无可用方案",
    "routing.noRouteFriendly": "当前没有可满足该任务类型的就绪套餐。请确认至少有一个对应能力的套餐已启用且填入了 API 密钥。",

    "settings.generalHeading": "常规设置",
    "settings.generalDesc": "设置界面语言、开机自启与本地数据目录。",
    "settings.langTitle": "界面语言",
    "settings.langDesc": "选择 LOA 界面显示语言。",
    "settings.autostartTitle": "开机自启",
    "settings.autostartDesc": "登录 macOS 时自动启动 LOA。",
    "settings.autostartLoading": "读取中...",
    "settings.autostartOn": "已开启",
    "settings.autostartOff": "已关闭",
    "settings.autostartUnavailable": "不可用",
    "settings.dataDirTitle": "本地数据目录",
    "settings.dataDirDesc": "在访达中打开 ~/.loa，查看配置、备份与日志。",
    "settings.openFolderBtn": "打开目录",

    "settings.serviceHeading": "服务状态与更新",
    "settings.serviceDesc": "查看本地服务状态、当前版本并检查更新。",
    "settings.checkUpdateBtn": "检查更新",
    "settings.techDetailsSummary": "查看运行环境与文件路径",
    "settings.kv.version": "当前版本",
    "settings.kv.status": "服务状态",
    "settings.kv.uptime": "已运行时间",
    "settings.kv.uptimeValue": "{sec} 秒（pid {pid}）",
    "settings.kv.runtime": "运行环境",
    "settings.kv.serviceUrl": "本地服务地址",
    "settings.kv.mcpHttp": "共享 MCP 地址",
    "settings.kv.configPath": "配置文件路径",
    "settings.kv.ledgerPath": "用量记录库",

    "dialog.secret.title": "设置 API 密钥",
    "dialog.secret.titleForPlan": "设置密钥：{name}",
    "dialog.secret.desc": "密钥会加密存入 macOS 钥匙串，绝不会以明文写入配置文件。",
    "dialog.secret.value": "API Key / 访问令牌",
    "dialog.secret.advancedSummary": "查看钥匙串存储位置",
    "dialog.secret.account": "账户标识",
    "dialog.secret.service": "服务名",
    "dialog.secret.submit": "保存密钥",

    "dialog.plan.addTitle": "添加 AI 套餐",
    "dialog.plan.editTitle": "编辑套餐：{name}",
    "dialog.plan.presetsLabel": "快捷模板",
    "dialog.plan.presetOpenai": "OpenAI 兼容",
    "dialog.plan.presetAnthropic": "Anthropic 兼容",
    "dialog.plan.displayName": "套餐名称",
    "dialog.plan.displayNamePlaceholder": "例如：我的编程套餐",
    "dialog.plan.id": "唯一标识（英文/数字）",
    "dialog.plan.providerType": "服务商类型",
    "dialog.plan.apiKey": "API 密钥（存入系统钥匙串）",
    "dialog.plan.apiKeyPlaceholderAdd": "请输入 API 密钥（必填）",
    "dialog.plan.apiKeyPlaceholderEdit": "留空则保持原密钥不变",
    "dialog.plan.modelsLabel": "可用模型列表",
    "dialog.plan.addModel": "+ 添加模型",
    "dialog.plan.switchToJson": "切换 JSON 编辑",
    "dialog.plan.switchToVisual": "切回可视化编辑",
    "dialog.plan.modelId": "模型 ID",
    "dialog.plan.modelAlias": "简称（选填）",
    "dialog.plan.modelProtocol": "接口协议",
    "dialog.plan.modelContext": "上下文长度",
    "dialog.plan.removeModel": "删除",
    "dialog.plan.advancedSummary": "接口地址、密钥引用与额度来源（高级）",
    "dialog.plan.endpointOpenai": "OpenAI 接口地址",
    "dialog.plan.endpointAnthropic": "Anthropic 接口地址",
    "dialog.plan.endpointImageGen": "生图接口地址",
    "dialog.plan.secretRef": "密钥引用（自动生成）",
    "dialog.plan.quotaSource": "额度查询方式",
    "dialog.plan.submit": "保存套餐",

    "dialog.switch.title": "指定终端默认套餐",
    "dialog.switch.titleForTool": "为 {tool} 指定默认套餐",
    "dialog.switch.desc": "系统会自动备份该工具原有配置，随时可以一键恢复原状。",
    "dialog.switch.plan": "选择套餐",
    "dialog.switch.model": "选择模型",
    "dialog.switch.mode": "接入方式",
    "dialog.switch.modeGateway": "安全本地代理（推荐 — 密钥留在钥匙串，自动统计用量）",
    "dialog.switch.modeDirect": "直连上游（关闭 LOA 也能用，但会把密钥写入工具配置）",
    "dialog.switch.submit": "应用设置",
    "dialog.switch.noEnabledPlans": "暂无已启用的套餐，请先在「套餐与额度」中启用或添加套餐。",
    "dialog.switch.noCompatibleModels": "所选套餐下没有可用于编程或对话的模型。",

    "dialog.confirm.deletePlanTitle": "移除套餐",
    "dialog.confirm.deletePlanDesc": "确认移除套餐「{name}」？这会将其从配置中删除（已存入钥匙串的密钥会保留）。",
    "dialog.confirm.confirmDelete": "确认移除",

    "dialog.log.title": "任务执行日志",
    "dialog.log.titleForRun": "任务日志：{runId}",

    "toast.quotasRefreshed": "已同步最新实时额度。",
    "toast.secretStored": "API 密钥已安全存入系统钥匙串。",
    "toast.planSaved": "已保存套餐「{name}」。",
    "toast.planEnabled": "已启用「{name}」。",
    "toast.planDisabled": "已暂停「{name}」。",
    "toast.planDeleted": "已移除套餐「{name}」。",
    "toast.profileRestored": "已恢复「{tool}」的原始配置。",
    "toast.profileAppliedWarning": "已应用到 {tool}。提示：{warning}",
    "toast.profileApplied": "已为 {tool} 绑定终端默认套餐。",
    "toast.primarySynced": "已成功接入 {target}。",
    "toast.primaryReconnected": "已重新接入 {target}。",
    "toast.primaryDisconnected": "已取消接入 {target}。",
    "toast.checkingUpdate": "正在检查更新...",
    "toast.updateAvailable": "发现新版本 v{version}。",
    "toast.updateInstalled": "新版本 v{version} 已就绪，重启后即可生效。",
    "toast.updateNote": "更新检查提示：{error}",
    "toast.upToDate": "当前 LOA v{version} 已是最新版本。",
    "toast.autostartEnabled": "已开启开机自启。",
    "toast.autostartDisabled": "已关闭开机自启。",
    "toast.waitingService": "正在连接 LOA 后台服务（127.0.0.1:4318）...",

    "select.empty": "暂无可选项",

    "error.tauriOnly": "此操作仅在 LOA 应用内可用。",
    "error.planAlreadyExists": "套餐标识「{id}」已存在，请直接使用编辑功能修改。",
    "error.missingApiKey": "添加套餐时必须填写 API 密钥。",
    "error.invalidModelsJson": "请至少配置一个有效的模型。",
    "error.missingEndpoint": "请至少填写一个接口地址（OpenAI、Anthropic 或生图地址）。",
    "error.missingModelCap": "请为模型「{id}」至少勾选一项能力。",
  },

  "zh-TW": {
    "app.title": "LOA — 本地 AI 資產控制中心",
    "lang.label": "語言",

    "nav.ariaLabel": "主導覽",
    "nav.home": "首頁",
    "nav.plans": "方案與額度",
    "nav.primary": "主力工具",
    "nav.cli": "終端工具",
    "nav.activity": "使用紀錄",
    "nav.moreGroup": "工具與系統",
    "nav.routing": "智慧選路測試",
    "nav.settings": "系統設定",

    "service.online": "背景服務執行中",
    "service.offline": "背景服務未連線",
    "service.meta": "{host} · pid\u00a0{pid}",

    "section.home.title": "首頁",
    "section.home.subtitle": "一覽你的 AI 方案餘額、接入狀態與近期使用情況。",
    "section.plans.title": "方案與額度",
    "section.plans.subtitle": "統一管理你的 AI 方案、鑰匙圈密鑰、模型清單與即時餘額。",
    "section.primary.title": "主力工具",
    "section.primary.subtitle": "連接你常用的主力 AI 軟體，讓它直接呼叫所有方案與本機工具。",
    "section.cli.title": "終端工具",
    "section.cli.subtitle": "偵測本機命令列 AI 工具，並可為終端互動一鍵指定預設方案。",
    "section.activity.title": "使用紀錄",
    "section.activity.subtitle": "瀏覽代理任務執行歷程、變更檔案與模型呼叫消耗明細。",
    "section.routing.title": "智慧選路測試",
    "section.routing.subtitle": "模擬不同任務與終端工具下，系統如何依餘額與相容性自動挑選最佳方案。",
    "section.settings.title": "系統設定",
    "section.settings.subtitle": "管理介面語言、啟動偏好、服務狀態與版本更新。",

    "actions.refresh": "重新整理",
    "actions.syncQuotas": "同步即時額度",
    "actions.managePlans": "管理方案",
    "actions.viewAllActivity": "檢視全部紀錄",
    "actions.cancel": "取消",
    "actions.close": "關閉",
    "actions.edit": "編輯",
    "actions.delete": "移除",
    "actions.enable": "啟用",
    "actions.disable": "暫停",
    "actions.log": "日誌",
    "actions.viewLog": "檢視日誌",
    "actions.dismiss": "收合引導",

    "home.onboardingTitle": "快速上手（已完成 {done}/{total}）",
    "home.onboardingSubtitle": "完成以下步驟，即可在主力工具中統一呼叫你購買的所有 AI 方案。",
    "home.step1Title": "設定方案密鑰",
    "home.step1DescReady": "已有 {count} 個方案密鑰就緒，可正常使用。",
    "home.step1DescTodo": "填入你的 API Key（安全儲存於系統鑰匙圈），啟用方案並同步額度。",
    "home.step1Action": "前往填入密鑰",
    "home.step2Title": "連接主力工具",
    "home.step2DescReady": "已接入 {count} 個主力工具，隨時可統一調度。",
    "home.step2DescTodo": "一鍵連接 Antigravity、Cursor 或 Claude，把全部能力裝進你的主力軟體。",
    "home.step2Action": "連接主力工具",
    "home.step3Title": "確認本機終端工具",
    "home.step3DescReady": "已偵測到 {count} 個本機 CLI 工具可供調度。",
    "home.step3DescTodo": "檢視本機已安裝的終端工具，或依需求綁定終端預設方案。",
    "home.step3Action": "檢視終端工具",
    "home.stepDone": "已完成",

    "home.quotasHeading": "方案額度與健康狀態",
    "home.quotasDesc": "優先顯示官方即時餘額視窗，無法直查時自動切換為本地用量統計。",
    "home.recentHeading": "最近任務",
    "home.recentDesc": "本機終端代理最近完成的任務紀錄。",
    "home.recentCaption": "最近終端代理任務紀錄",
    "home.kpi.availablePlans": "可用方案",
    "home.kpi.availablePlansSub": "已啟用方案",
    "home.kpi.availablePlansSubPaused": "共 {total} 個 · {paused} 個已暫停",
    "home.kpi.cliTools": "終端工具",
    "home.kpi.cliToolsSubReady": "本機已安裝可用",
    "home.kpi.cliToolsSubEmpty": "暫未偵測到可用工具",
    "home.kpi.primaryTool": "目前主力工具",
    "home.kpi.primaryToolNone": "未接入",
    "home.kpi.primaryToolNoneSub": "前往「主力工具」一鍵接入",
    "home.kpi.primaryToolConnectedSub": "已接入",
    "home.kpi.primaryToolMoreSub": "另有 {count} 個已接入",
    "home.kpi.totalCalls": "累計呼叫次數",
    "home.kpi.totalCallsSub": "{ok} 成功 · {err} 失敗",

    "quota.apiExact": "官方即時額度",
    "quota.localEstimated": "本地用量統計",
    "quota.resetsInHours": " · {value} 小時後重設",
    "quota.resetsInDays": " · {value} 天後重設",
    "quota.pctLeft": "剩餘 {pct}%",
    "quota.cycleFallback": "統計週期：{cycle}（本地自動計次）",
    "quota.localUsage": "本地累計：<strong>{reqs}</strong> 次呼叫 · <strong>{tokens}</strong> tokens · <strong>{imgs}</strong> 張圖",
    "quota.friendlyMissingKey": "尚未輸入 API 密鑰，填寫後即可啟用此方案並取得即時額度。",
    "quota.friendlyArkcli": "目前環境暫無法呼叫火山額度查詢工具（arkcli），已自動使用本地統計。",
    "quota.friendlyRemoteUnavailable": "暫無法取得官方即時餘額，目前顯示本地統計用量。",
    "quota.techDetails": "檢視技術詳情",
    "quota.setKeyNow": "立即設定密鑰",

    "plans.heading": "我的 AI 方案",
    "plans.desc": "在同一處管理方案、密鑰、模型與額度。API 密鑰加密保存於 macOS 鑰匙圈，絕不寫入明文。",
    "plans.addBtn": "+ 新增方案",
    "plans.empty": "尚未設定任何方案，點擊右上角「+ 新增方案」即可透過範本快速建立。",
    "plans.badge.disabled": "已暫停",
    "plans.badge.ready": "已就緒",
    "plans.badge.missingKey": "待填密鑰",
    "plans.setKeyBtn": "設定密鑰",
    "plans.updateKeyBtn": "更新密鑰",
    "plans.modelsCount": "{count} 個模型",

    "primary.bannerTitle": "把所有方案與本機工具，直接裝進你最順手的主力軟體",
    "primary.bannerDesc": "接入後，主力工具可直接自動探索並呼叫你的全部方案、影像/搜尋模型與終端代理。寫入前會自動備份原有設定，絕不破壞現有外掛。",
    "primary.modeLabel": "連線方式",
    "primary.modeHelpAria": "檢視自動託管與共用背景服務的差異與選擇建議",
    "primary.modeAuto": "自動託管（推薦）",
    "primary.modeAutoHelp": "由主力工具依需求自動啟動並管理專屬的 LOA 本地行程。即使完全退出 LOA 也能正常呼叫，對各用戶端相容性最佳。",
    "primary.modeShared": "共用背景服務",
    "primary.modeSharedHelp": "多個主力工具透過本機埠（127.0.0.1:4318）共用同一個 LOA 背景服務。行程更少且設定變更即時生效，但需保持 LOA 在背景執行。",
    "primary.modeChoiceTip": "選擇建議：日常省心首選「自動託管」；若習慣長期常駐 LOA 且同時使用多個 IDE，可選「共用背景服務」。",
    "primary.statusConnected": "已接入",
    "primary.statusNotConnected": "未接入",
    "primary.skillReady": "動態技能已同步",
    "primary.modeTagStdio": "自動託管",
    "primary.modeTagHttp": "共用服務",
    "primary.configLabel": "設定檔：",
    "primary.connectBtn": "一鍵接入",
    "primary.reconnectBtn": "重新接入",
    "primary.disconnectBtn": "取消接入",
    "primary.client.antigravity.name": "Antigravity",
    "primary.client.antigravity.desc": "自動註冊統一調度服務並產生即時資產技能，開箱即用。",
    "primary.client.cursor.name": "Cursor",
    "primary.client.cursor.desc": "寫入 ~/.cursor/mcp.json，讓 Cursor Agent 直接呼叫你的多方案與生圖能力。",
    "primary.client.claude-code.name": "Claude Code",
    "primary.client.claude-code.desc": "寫入 ~/.claude.json，讓 Claude Code 具備跨方案調度與多模態呼叫能力。",
    "primary.client.claude-desktop.name": "Claude Desktop",
    "primary.client.claude-desktop.desc": "接入 macOS 版 Claude 桌面端，不影響你既有的其他服務設定。",

    "cli.bannerTitle": "本機命令列 AI 工具與終端預設方案",
    "cli.bannerDesc": "主力工具按次呼叫這些 CLI 時會自動隔離、不更動原設定。若你平時也會直接在終端輸入指令，可在此為它指定預設方案，隨時一鍵還原。",
    "cli.badge.installed": "已安裝",
    "cli.badge.notFound": "未安裝",
    "cli.activeTitle": "已指定終端預設方案（{mode}）",
    "cli.modeGateway": "安全本地代理",
    "cli.modeDirect": "直連上游",
    "cli.targetLine": "生效設定：{path}",
    "cli.noOverride": "目前維持工具原生設定（未做終端覆寫）。",
    "cli.binaryLabel": "程式路徑：",
    "cli.notDetected": "本機未偵測到此工具",
    "cli.setPlanBtn": "指定預設方案",
    "cli.changePlanBtn": "更換方案",
    "cli.restoreBtn": "還原原設定",
    "cli.desc.opencode": "開源終端程式設計代理，原生相容 OpenAI 與 Anthropic 介面。",
    "cli.desc.kimi": "Kimi 命令列程式設計工具，支援 OpenAI 與 Anthropic 協定。",
    "cli.desc.claude": "Anthropic 官方終端工具（自動支援跨協定方案轉發）。",

    "activity.tabRuns": "代理任務紀錄",
    "activity.tabUsage": "模型呼叫明細",
    "activity.runsCaption": "終端代理任務執行歷程",
    "activity.usageCaption": "模型與代理呼叫消耗紀錄",

    "table.taskId": "任務編號",
    "table.time": "時間",
    "table.tool": "工具",
    "table.planModel": "方案 / 模型",
    "table.status": "狀態",
    "table.changedFiles": "變更檔案",
    "table.tokens": "Token",
    "table.duration": "耗時",
    "table.action": "操作",
    "table.log": "日誌",
    "table.source": "呼叫來源",
    "table.plan": "方案",
    "table.model": "模型",
    "table.usage": "消耗 / 產物",
    "table.latency": "回應耗時",
    "table.emptyRuns": "尚無代理任務紀錄。",
    "table.emptyUsage": "尚無模型呼叫明細。",
    "table.imgSuffix": " · {count} 張圖",

    "source.agent_proxy": "代理任務",
    "source.model_direct": "模型直連",
    "source.static_proxy": "終端代理",

    "status.succeeded": "成功",
    "status.failed": "失敗",
    "status.timed_out": "逾時",
    "status.ok": "正常",
    "status.error": "失敗",

    "cap.coding": "程式設計",
    "cap.text": "文字對話",
    "cap.image_gen": "影像生成",
    "cap.web_search": "聯網搜尋",
    "cap.video_gen": "影片生成",

    "provider.openai_compatible": "OpenAI 相容介面",
    "provider.anthropic_compatible": "Anthropic 相容介面",
    "provider.minimax": "MiniMax",
    "provider.volcengine_ark": "火山引擎方舟",

    "quotaSource.local_ledger": "本地自動統計",
    "quotaSource.minimax_token_plan_api": "MiniMax 官方額度介面",
    "quotaSource.volc_arkcli": "火山引擎 arkcli 查詢",

    "routing.heading": "自動選路模擬器",
    "routing.desc": "選擇任務類型與目標終端工具，預覽 LOA 在自動模式下會優先選中哪個方案與模型，以及備援順序。",
    "routing.capability": "任務類型",
    "routing.cliTool": "目標終端工具",
    "routing.toolAny": "模型直連（不經終端工具）",
    "routing.bypassCache": "測試前拉取最新額度",
    "routing.evaluateBtn": "開始測試",
    "routing.selectedPrimary": "優先推薦",
    "routing.failover": "備援 #{index}",
    "routing.protoTranslated": "{client} → {upstream}（自動協定轉換）",
    "routing.protoDirect": "{client}（原生直通）",
    "routing.direct": "直連呼叫",
    "routing.protocolMeta": "{subId} · {proto}",
    "routing.score": "綜合評分 {score}",
    "routing.noRoute": "無可用方案",
    "routing.noRouteFriendly": "目前沒有符合此任務類型的就緒方案。請確認至少有一個對應能力的方案已啟用並填寫了 API 密鑰。",

    "settings.generalHeading": "一般設定",
    "settings.generalDesc": "設定介面語言、開機啟動與本地資料目錄。",
    "settings.langTitle": "介面語言",
    "settings.langDesc": "選擇 LOA 介面顯示語言。",
    "settings.autostartTitle": "開機自動啟動",
    "settings.autostartDesc": "登入 macOS 時自動啟動 LOA。",
    "settings.autostartLoading": "讀取中...",
    "settings.autostartOn": "已開啟",
    "settings.autostartOff": "已關閉",
    "settings.autostartUnavailable": "不可用",
    "settings.dataDirTitle": "本地資料目錄",
    "settings.dataDirDesc": "在 Finder 中開啟 ~/.loa，檢視設定、備份與日誌。",
    "settings.openFolderBtn": "開啟目錄",

    "settings.serviceHeading": "服務狀態與更新",
    "settings.serviceDesc": "檢視本地服務狀態、目前版本並檢查更新。",
    "settings.checkUpdateBtn": "檢查更新",
    "settings.techDetailsSummary": "檢視執行環境與檔案路徑",
    "settings.kv.version": "目前版本",
    "settings.kv.status": "服務狀態",
    "settings.kv.uptime": "已執行時間",
    "settings.kv.uptimeValue": "{sec} 秒（pid {pid}）",
    "settings.kv.runtime": "執行環境",
    "settings.kv.serviceUrl": "本地服務位址",
    "settings.kv.mcpHttp": "共用 MCP 位址",
    "settings.kv.configPath": "設定檔路徑",
    "settings.kv.ledgerPath": "用量紀錄庫",

    "dialog.secret.title": "設定 API 密鑰",
    "dialog.secret.titleForPlan": "設定密鑰：{name}",
    "dialog.secret.desc": "密鑰會加密儲存於 macOS 鑰匙圈，絕不會以明文寫入設定檔。",
    "dialog.secret.value": "API Key / 存取權杖",
    "dialog.secret.advancedSummary": "檢視鑰匙圈儲存位置",
    "dialog.secret.account": "帳戶識別",
    "dialog.secret.service": "服務名稱",
    "dialog.secret.submit": "儲存密鑰",

    "dialog.plan.addTitle": "新增 AI 方案",
    "dialog.plan.editTitle": "編輯方案：{name}",
    "dialog.plan.presetsLabel": "快捷範本",
    "dialog.plan.presetOpenai": "OpenAI 相容",
    "dialog.plan.presetAnthropic": "Anthropic 相容",
    "dialog.plan.displayName": "方案名稱",
    "dialog.plan.displayNamePlaceholder": "例如：我的程式設計方案",
    "dialog.plan.id": "唯一識別（英文/數字）",
    "dialog.plan.providerType": "供應商類型",
    "dialog.plan.apiKey": "API 密鑰（存入系統鑰匙圈）",
    "dialog.plan.apiKeyPlaceholderAdd": "請輸入 API 密鑰（必填）",
    "dialog.plan.apiKeyPlaceholderEdit": "留空則維持原密鑰不變",
    "dialog.plan.modelsLabel": "可用模型清單",
    "dialog.plan.addModel": "+ 新增模型",
    "dialog.plan.switchToJson": "切換 JSON 編輯",
    "dialog.plan.switchToVisual": "切回視覺化編輯",
    "dialog.plan.modelId": "模型 ID",
    "dialog.plan.modelAlias": "簡稱（選填）",
    "dialog.plan.modelProtocol": "介面協定",
    "dialog.plan.modelContext": "上下文長度",
    "dialog.plan.removeModel": "移除",
    "dialog.plan.advancedSummary": "介面位址、密鑰參照與額度來源（進階）",
    "dialog.plan.endpointOpenai": "OpenAI 介面位址",
    "dialog.plan.endpointAnthropic": "Anthropic 介面位址",
    "dialog.plan.endpointImageGen": "生圖介面位址",
    "dialog.plan.secretRef": "密鑰參照（自動產生）",
    "dialog.plan.quotaSource": "額度查詢方式",
    "dialog.plan.submit": "儲存方案",

    "dialog.switch.title": "指定終端預設方案",
    "dialog.switch.titleForTool": "為 {tool} 指定預設方案",
    "dialog.switch.desc": "系統會自動備份該工具原有設定，隨時可以一鍵還原。",
    "dialog.switch.plan": "選擇方案",
    "dialog.switch.model": "選擇模型",
    "dialog.switch.mode": "接入方式",
    "dialog.switch.modeGateway": "安全本地代理（推薦 — 密鑰留在鑰匙圈，自動統計用量）",
    "dialog.switch.modeDirect": "直連上游（關閉 LOA 也能用，但會把密鑰寫入工具設定）",
    "dialog.switch.submit": "套用設定",
    "dialog.switch.noEnabledPlans": "尚無已啟用的方案，請先在「方案與額度」中啟用或新增方案。",
    "dialog.switch.noCompatibleModels": "所選方案下沒有可用於程式設計或對話的模型。",

    "dialog.confirm.deletePlanTitle": "移除方案",
    "dialog.confirm.deletePlanDesc": "確定要移除方案「{name}」嗎？這會將其從設定中刪除（已存入鑰匙圈的密鑰會保留）。",
    "dialog.confirm.confirmDelete": "確認移除",

    "dialog.log.title": "任務執行日誌",
    "dialog.log.titleForRun": "任務日誌：{runId}",

    "toast.quotasRefreshed": "已同步最新即時額度。",
    "toast.secretStored": "API 密鑰已安全存入系統鑰匙圈。",
    "toast.planSaved": "已儲存方案「{name}」。",
    "toast.planEnabled": "已啟用「{name}」。",
    "toast.planDisabled": "已暫停「{name}」。",
    "toast.planDeleted": "已移除方案「{name}」。",
    "toast.profileRestored": "已還原「{tool}」的原始設定。",
    "toast.profileAppliedWarning": "已套用至 {tool}。提示：{warning}",
    "toast.profileApplied": "已為 {tool} 綁定終端預設方案。",
    "toast.primarySynced": "已成功接入 {target}。",
    "toast.primaryReconnected": "已重新接入 {target}。",
    "toast.primaryDisconnected": "已取消接入 {target}。",
    "toast.checkingUpdate": "正在檢查更新...",
    "toast.updateAvailable": "發現新版本 v{version}。",
    "toast.updateInstalled": "新版本 v{version} 已就緒，重新啟動後即可生效。",
    "toast.updateNote": "更新檢查提示：{error}",
    "toast.upToDate": "目前 LOA v{version} 已是最新版本。",
    "toast.autostartEnabled": "已開啟開機自動啟動。",
    "toast.autostartDisabled": "已關閉開機自動啟動。",
    "toast.waitingService": "正在連接 LOA 背景服務（127.0.0.1:4318）...",

    "select.empty": "尚無可選項",

    "error.tauriOnly": "此操作僅在 LOA 應用程式內可用。",
    "error.planAlreadyExists": "方案識別「{id}」已存在，請直接使用編輯功能修改。",
    "error.missingApiKey": "新增方案時必須填寫 API 密鑰。",
    "error.invalidModelsJson": "請至少設定一個有效的模型。",
    "error.missingEndpoint": "請至少填寫一個介面位址（OpenAI、Anthropic 或生圖位址）。",
    "error.missingModelCap": "請為模型「{id}」至少勾選一項能力。",
  },
};

const LOCALE_MAP = new Map([
  ["en", "en"],
  ["en-us", "en"],
  ["en-gb", "en"],
  ["zh", "zh-CN"],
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
  const lower = trimmed.toLowerCase();
  if (LOCALE_MAP.has(lower)) {
    return LOCALE_MAP.get(lower);
  }
  if (lower.startsWith("zh-hant") || lower.startsWith("zh-tw") || lower.startsWith("zh-hk") || lower.startsWith("zh-mo")) {
    return "zh-TW";
  }
  if (lower.startsWith("zh")) {
    return "zh-CN";
  }
  if (lower.startsWith("en")) {
    return "en";
  }
  return null;
}

export function detectBrowserLocale(nav = typeof navigator !== "undefined" ? navigator : null) {
  if (!nav) return DEFAULT_LOCALE;
  const candidates = Array.isArray(nav.languages) && nav.languages.length > 0
    ? nav.languages
    : nav.language
      ? [nav.language]
      : [];
  for (const cand of candidates) {
    const normalized = normalizeLocale(cand);
    if (normalized) return normalized;
  }
  return DEFAULT_LOCALE;
}

export function loadSavedLocale(
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  nav = typeof navigator !== "undefined" ? navigator : null
) {
  if (storage) {
    try {
      const saved = storage.getItem(STORAGE_KEY);
      const normalized = normalizeLocale(saved);
      if (normalized) return normalized;
    } catch {
      // Ignore storage read errors
    }
  }
  return detectBrowserLocale(nav);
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

export function initI18n(
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  nav = typeof navigator !== "undefined" ? navigator : null
) {
  const initial = loadSavedLocale(storage, nav);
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
