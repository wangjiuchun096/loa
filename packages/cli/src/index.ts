import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import {
  CapabilitySchema,
  DefaultSecretResolver,
  LOA_VERSION,
  PrimaryToolTargetSchema,
  PrimaryToolTransportSchema,
  UsageLedger,
  checkForUpdates,
  configExists,
  detectInstallMethod,
  expandHome,
  generateDefaultConfigYaml,
  getDefaultConfigPath,
  getQuotaSummaries,
  getSelfSpawnSpec,
  isStandaloneBinary,
  loadConfig,
  selectOptimalRoute,
  setMacKeychainSecret,
} from "@loa-ai/core";
import { LocalGatewayServer, invokeModelDirect } from "@loa-ai/gateway";
import {
  ToolRegistry,
  applyStaticProfile,
  invokeAgent,
  loadStaticProfilesState,
  restoreStaticProfile,
} from "@loa-ai/runner";
import { startStdioMcpServer, syncPrimaryTool } from "@loa-ai/mcp-server";
import {
  LoaDaemonServer,
  getDaemonStatus,
  installLaunchAgent,
  removeDaemonPidFile,
  startDaemonDetached,
  stopDaemon,
  uninstallLaunchAgent,
  writeDaemonPidFile,
} from "@loa-ai/daemon";

const execFileAsync = promisify(execFile);

export function getCurrentBinScriptPath(): string {
  if (isStandaloneBinary()) {
    return process.execPath;
  }
  const thisFile = import.meta.url ? fileURLToPath(import.meta.url) : process.argv[1] ?? "";
  const thisDir = path.dirname(thisFile);
  // In monorepo build, this file is packages/cli/dist/index.js and bin is sibling bin.js.
  // In single-file release bundle, this file IS the executable loa.mjs itself.
  const siblingBin = path.resolve(thisDir, "bin.js");
  if (fs.existsSync(siblingBin)) {
    return siblingBin;
  }
  return thisFile;
}

async function openUrlInBrowser(url: string): Promise<void> {
  if (process.platform === "darwin") {
    await execFileAsync("open", [url]);
  } else if (process.platform === "linux") {
    await execFileAsync("xdg-open", [url]);
  } else if (process.platform === "win32") {
    await execFileAsync("cmd", ["/c", "start", "", url]);
  }
}

export function createCliProgram(): Command {
  const program = new Command();
  program
    .name("loa")
    .description("LOA (Leader of AI) — Local AI asset control plane & unified dispatch layer")
    .version(LOA_VERSION);

  program
    .command("init")
    .description("Create a starter ~/.loa/config.yaml configuration file")
    .option("-c, --config <path>", "Custom config path")
    .option("-f, --force", "Overwrite existing config file", false)
    .action(async (opts: { config?: string; force: boolean }) => {
      const targetPath = path.resolve(expandHome(opts.config ?? getDefaultConfigPath()));
      if (!opts.force && (await configExists(targetPath))) {
        console.error(`Config already exists at ${targetPath}. Use --force to overwrite.`);
        process.exitCode = 1;
        return;
      }
      await fsp.mkdir(path.dirname(targetPath), { recursive: true });
      await fsp.writeFile(targetPath, generateDefaultConfigYaml(), "utf8");
      console.log(`Created LOA config at: ${targetPath}`);
      console.log("Next steps:");
      console.log("  1. Set your API keys via env vars or `loa secret set <name>` (macOS Keychain)");
      console.log("  2. Or launch the local control panel via `loa ui`");
      console.log("  3. Run `loa doctor` to verify subscriptions and local CLIs");
      console.log("  4. Run `loa sync-primary antigravity` to empower your primary tool");
    });

  program
    .command("doctor")
    .description("Check config, credentials, SQLite ledger, local CLI tools, daemon, and primary tool sync")
    .option("-c, --config <path>", "Custom config path")
    .option("--json", "Output JSON report", false)
    .action(async (opts: { config?: string; json: boolean }) => {
      const secretResolver = new DefaultSecretResolver();
      const toolRegistry = new ToolRegistry();
      const ledger = new UsageLedger();

      const { config, path: cfgPath } = await loadConfig(opts.config);
      const subChecks = [];
      for (const [subId, sub] of Object.entries(config.subscriptions)) {
        const secret = await secretResolver.check(sub.auth.secret_ref);
        subChecks.push({
          id: subId,
          display_name: sub.display_name,
          enabled: sub.enabled,
          secret_available: secret.available,
          secret_detail: secret.detail,
          models: sub.models.length,
        });
      }

      const [tools, daemonStatus, staticState] = await Promise.all([
        toolRegistry.detectAll(config),
        getDaemonStatus({ host: config.daemon.host, port: config.daemon.port }),
        loadStaticProfilesState(),
      ]);

      const mcpConfigPath = path.resolve(expandHome(config.primary_tool.mcp_config_path));
      const skillPath = path.resolve(expandHome(config.primary_tool.skill_path));
      let mcpSynced = false;
      let skillSynced = false;

      try {
        const raw = await fsp.readFile(mcpConfigPath, "utf8");
        const parsed = JSON.parse(raw) as { mcpServers?: Record<string, unknown> };
        mcpSynced = Boolean(parsed?.mcpServers?.["loa"]);
      } catch {
        mcpSynced = false;
      }

      try {
        await fsp.access(skillPath);
        skillSynced = true;
      } catch {
        skillSynced = false;
      }

      const report = {
        version: LOA_VERSION,
        config_path: cfgPath,
        ledger_path: ledger.path,
        ledger_backend: ledger.backend,
        node_version: process.version,
        daemon: daemonStatus,
        subscriptions: subChecks,
        tools,
        static_profiles: Object.keys(staticState.profiles),
        primary_tool: {
          name: config.primary_tool.name,
          mcp_config_path: mcpConfigPath,
          mcp_synced: mcpSynced,
          skill_path: skillPath,
          skill_synced: skillSynced,
        },
      };

      if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
        return;
      }

      console.log(`LOA Doctor v${LOA_VERSION} — config: ${cfgPath} (Node ${process.version})\n`);
      console.log("Subscriptions:");
      for (const s of subChecks) {
        const mark = !s.enabled ? "[OFF]" : s.secret_available ? "[OK] " : "[ERR]";
        console.log(`  ${mark} ${s.id} (${s.display_name}) — ${s.secret_detail} (${s.models} models)`);
      }

      console.log("\nLocal CLI Tools:");
      for (const t of tools) {
        const mark = t.installed ? "[OK] " : "[MISS]";
        const staticEntry = staticState.profiles[t.id];
        const staticNote = staticEntry
          ? ` [static: ${staticEntry.subscriptionId}/${staticEntry.modelId} (${staticEntry.mode})]`
          : "";
        const info = t.installed
          ? `${t.binaryPath} (${t.version ?? "version unknown"})${staticNote}`
          : (t.error ?? "not found");
        console.log(`  ${mark} ${t.id} — ${info}`);
      }

      console.log("\nControl Plane & Storage:");
      console.log(`  [OK]  Ledger: ${ledger.backend} (${ledger.path})`);
      console.log(
        `  ${daemonStatus.healthy ? "[OK] " : "[IDLE]"} Daemon: ${
          daemonStatus.healthy
            ? `running at ${daemonStatus.baseUrl} (pid ${daemonStatus.pid ?? "external"})`
            : `not running (start with \`loa daemon start\` or \`loa ui\`)`
        }`
      );
      console.log(
        `  ${daemonStatus.launchAgentInstalled ? "[OK] " : "[INFO]"} macOS LaunchAgent: ${
          daemonStatus.launchAgentInstalled ? daemonStatus.launchAgentPath : "not installed"
        }`
      );

      console.log(`\nPrimary Tool (${config.primary_tool.name}):`);
      console.log(`  ${mcpSynced ? "[OK] " : "[TODO]"} MCP config: ${mcpConfigPath}`);
      console.log(`  ${skillSynced ? "[OK] " : "[TODO]"} Asset Skill: ${skillPath}`);
    });

  program
    .command("assets")
    .description("Show configured subscriptions, models, local tools, and quota/usage summary")
    .option("-c, --config <path>", "Custom config path")
    .option("--refresh-quota", "Fetch live remote quota APIs", false)
    .option("--json", "Output JSON", false)
    .action(async (opts: { config?: string; refreshQuota: boolean; json: boolean }) => {
      const secretResolver = new DefaultSecretResolver();
      const ledger = new UsageLedger();
      const toolRegistry = new ToolRegistry();
      const { config } = await loadConfig(opts.config);

      const quotas = await getQuotaSummaries(config, secretResolver, ledger, {
        refresh: opts.refreshQuota,
      });
      const tools = await toolRegistry.detectAll(config);

      if (opts.json) {
        console.log(JSON.stringify({ quotas, tools }, null, 2));
        return;
      }

      console.log("=== Subscriptions & Quotas ===");
      for (const q of quotas) {
        console.log(
          `\n${q.subscriptionId} (${q.displayName}) [${q.accuracy}, cycle: ${q.resetCycle}]`
        );
        console.log(
          `  Local ledger: ${q.localUsage.requests} reqs, ${q.localUsage.totalTokens} tokens, ${q.localUsage.generatedImages} images`
        );
        if (q.remoteQuota) {
          console.log(`  Remote quota: ${JSON.stringify(q.remoteQuota)}`);
        } else if (q.remoteError) {
          console.log(`  Remote quota note: ${q.remoteError}`);
        }
        const sub = config.subscriptions[q.subscriptionId];
        if (sub) {
          for (const m of sub.models) {
            console.log(
              `  - ${m.id}${m.alias ? ` (alias: ${m.alias})` : ""} [${m.capabilities.join(", ")}] via ${m.preferred_protocol}`
            );
          }
        }
      }

      console.log("\n=== Local CLI Tools ===");
      for (const t of tools) {
        console.log(
          `  - ${t.id}: ${t.installed ? `${t.binaryPath} (${t.version ?? "ok"})` : `unavailable (${t.error})`}`
        );
      }
    });

  program
    .command("route")
    .description("Preview quota-aware optimal subscription x model selection and failover order")
    .option("--capability <cap>", "Target capability: text | coding | image_gen | video_gen | web_search", "coding")
    .option("--tool <id>", "Optional CLI tool ID (opencode | kimi | claude) to factor protocol fit")
    .option("-s, --subscription <id>", "Optional subscription filter or 'auto'", "auto")
    .option("-m, --model <id>", "Optional model filter or 'auto'", "auto")
    .option("--refresh-quota", "Bypass cache and query live quota APIs", false)
    .option("--json", "Output JSON", false)
    .option("-c, --config <path>", "Custom config path")
    .action(
      async (opts: {
        capability: string;
        tool?: string;
        subscription: string;
        model: string;
        refreshQuota: boolean;
        json: boolean;
        config?: string;
      }) => {
        const capParsed = CapabilitySchema.safeParse(opts.capability);
        if (!capParsed.success) {
          console.error(`Invalid capability "${opts.capability}". Use: text, coding, image_gen, video_gen, web_search.`);
          process.exitCode = 1;
          return;
        }

        const { config } = await loadConfig(opts.config);
        const secretResolver = new DefaultSecretResolver();
        const ledger = new UsageLedger();
        const toolRegistry = new ToolRegistry();

        let toolSupportedProtocols;
        let toolPreferredProtocol;
        if (opts.tool) {
          const adapter = toolRegistry.get(opts.tool);
          if (!adapter) {
            console.error(
              `Unknown tool "${opts.tool}". Supported: ${toolRegistry.listIds().join(", ")}`
            );
            process.exitCode = 1;
            return;
          }
          toolSupportedProtocols = adapter.supportedProtocols();
          toolPreferredProtocol = config.tools[opts.tool]?.preferred_protocol;
        }

        const decision = await selectOptimalRoute(config, secretResolver, ledger, {
          capability: capParsed.data,
          subscription: opts.subscription,
          model: opts.model,
          toolSupportedProtocols,
          toolPreferredProtocol,
          refreshQuota: opts.refreshQuota,
        });

        if (opts.json) {
          console.log(JSON.stringify(decision, null, 2));
          return;
        }

        console.log(
          `Optimal Route for capability="${capParsed.data}"${opts.tool ? ` tool="${opts.tool}"` : ""}:`
        );
        console.log(
          `  Selected: ${decision.selected.subscriptionId} / ${decision.selected.modelId} (score: ${decision.selected.score})`
        );
        console.log(`  Reasons:  ${decision.selected.reasons.join("; ")}`);
        if (decision.fallbacks.length > 0) {
          console.log("\nFailover Order:");
          decision.fallbacks.forEach((fb, i) => {
            console.log(
              `  ${i + 1}. ${fb.subscriptionId} / ${fb.modelId} (score: ${fb.score}) — ${fb.reasons.join("; ")}`
            );
          });
        }
      }
    );

  // Daemon commands
  const daemonCmd = program
    .command("daemon")
    .description("Manage the persistent LOA local control plane daemon (Web UI + Gateway + Streamable HTTP MCP)");

  daemonCmd
    .command("start")
    .description("Start the LOA daemon (background by default; pass --foreground for launchd/debugging)")
    .option("--host <host>", "Loopback host (127.0.0.1 or localhost)")
    .option("-p, --port <port>", "Port number (default from config or 4318)")
    .option("-c, --config <path>", "Custom config path")
    .option("--foreground", "Run in foreground instead of detaching", false)
    .action(
      async (opts: { host?: string; port?: string; config?: string; foreground: boolean }) => {
        let cfgHost = opts.host;
        let cfgPort = opts.port ? Number(opts.port) : undefined;
        try {
          const { config } = await loadConfig(opts.config);
          cfgHost = cfgHost ?? config.daemon.host;
          cfgPort = cfgPort ?? config.daemon.port;
        } catch {
          cfgHost = cfgHost ?? "127.0.0.1";
          cfgPort = cfgPort ?? 4318;
        }

        if (!opts.foreground) {
          const status = await startDaemonDetached({
            cliScriptPath: getCurrentBinScriptPath(),
            host: cfgHost,
            port: cfgPort,
            configPath: opts.config,
          });
          console.log(`LOA daemon is running at ${status.baseUrl} (pid ${status.pid ?? "running"})`);
          console.log(`  Web Control Panel:   ${status.baseUrl}`);
          console.log(`  Streamable HTTP MCP: ${status.baseUrl}/mcp`);
          console.log(`  Log file:            ${status.logPath}`);
          return;
        }

        const daemon = new LoaDaemonServer({
          configPath: opts.config,
          host: cfgHost,
          port: cfgPort,
          cliScriptPath: getCurrentBinScriptPath(),
        });
        const bound = await daemon.start(cfgPort);
        await writeDaemonPidFile({
          pid: process.pid,
          host: bound.host,
          port: bound.port,
          startedAt: new Date().toISOString(),
          version: LOA_VERSION,
          configPath: opts.config,
        });

        console.log(
          `[loa-daemon] v${LOA_VERSION} listening on ${bound.baseUrl} (pid ${process.pid}, mcp=${bound.baseUrl}/mcp)`
        );

        const shutdown = async () => {
          await daemon.stop().catch(() => undefined);
          await removeDaemonPidFile().catch(() => undefined);
          process.exit(0);
        };
        process.once("SIGINT", () => void shutdown());
        process.once("SIGTERM", () => void shutdown());
      }
    );

  daemonCmd
    .command("stop")
    .description("Stop the running LOA daemon")
    .action(async () => {
      const res = await stopDaemon();
      console.log(res.message);
    });

  daemonCmd
    .command("restart")
    .description("Restart the LOA daemon")
    .option("-p, --port <port>", "Port number")
    .option("-c, --config <path>", "Custom config path")
    .action(async (opts: { port?: string; config?: string }) => {
      const stopRes = await stopDaemon();
      console.log(stopRes.message);
      const status = await startDaemonDetached({
        cliScriptPath: getCurrentBinScriptPath(),
        port: opts.port ? Number(opts.port) : undefined,
        configPath: opts.config,
      });
      console.log(`LOA daemon restarted at ${status.baseUrl} (pid ${status.pid ?? "running"})`);
    });

  daemonCmd
    .command("status")
    .description("Check LOA daemon status")
    .option("--json", "Output JSON", false)
    .option("-c, --config <path>", "Custom config path")
    .action(async (opts: { json: boolean; config?: string }) => {
      let host = "127.0.0.1";
      let port = 4318;
      try {
        const { config } = await loadConfig(opts.config);
        host = config.daemon.host;
        port = config.daemon.port;
      } catch {
        // default host/port
      }
      const status = await getDaemonStatus({ host, port });
      if (opts.json) {
        console.log(JSON.stringify(status, null, 2));
        return;
      }
      if (status.healthy) {
        console.log(`LOA daemon: RUNNING at ${status.baseUrl} (pid ${status.pid ?? "external"})`);
      } else {
        console.log(`LOA daemon: STOPPED (expected ${status.baseUrl})`);
      }
      console.log(`  Log file:    ${status.logPath}`);
      console.log(
        `  LaunchAgent: ${status.launchAgentInstalled ? `installed (${status.launchAgentPath})` : "not installed"}`
      );
    });

  daemonCmd
    .command("install-service")
    .description("Install macOS LaunchAgent so LOA daemon auto-starts on login")
    .option("-p, --port <port>", "Port number")
    .option("-c, --config <path>", "Custom config path")
    .action(async (opts: { port?: string; config?: string }) => {
      let host = "127.0.0.1";
      let port = opts.port ? Number(opts.port) : 4318;
      try {
        const { config } = await loadConfig(opts.config);
        host = config.daemon.host;
        if (!opts.port) port = config.daemon.port;
      } catch {
        // use defaults
      }
      const res = await installLaunchAgent({
        cliScriptPath: getCurrentBinScriptPath(),
        host,
        port,
        configPath: opts.config,
      });
      console.log(`Installed macOS LaunchAgent: ${res.plistPath}`);
      console.log(`  Loaded via launchctl: ${res.loaded ? "yes" : "no"}`);
      if (res.note) console.log(`  Note: ${res.note}`);
    });

  daemonCmd
    .command("uninstall-service")
    .description("Unload and remove the macOS LaunchAgent")
    .action(async () => {
      const res = await uninstallLaunchAgent();
      console.log(
        res.removed
          ? `Removed macOS LaunchAgent: ${res.plistPath}`
          : `No LaunchAgent found at ${res.plistPath}`
      );
    });

  // UI shortcut command
  program
    .command("ui")
    .description("Ensure LOA daemon is running and open the local Web Control Panel")
    .option("-p, --port <port>", "Port number")
    .option("-c, --config <path>", "Custom config path")
    .option("--no-open", "Do not automatically open the browser")
    .action(async (opts: { port?: string; config?: string; open: boolean }) => {
      let host = "127.0.0.1";
      let port = opts.port ? Number(opts.port) : 4318;
      try {
        const { config } = await loadConfig(opts.config);
        host = config.daemon.host;
        if (!opts.port) port = config.daemon.port;
      } catch {
        // use defaults
      }
      const status = await startDaemonDetached({
        cliScriptPath: getCurrentBinScriptPath(),
        host,
        port,
        configPath: opts.config,
      });
      console.log(`LOA Control Panel: ${status.baseUrl}`);
      if (opts.open) {
        await openUrlInBrowser(status.baseUrl).catch(() => undefined);
      }
    });

  // Static Profile Switching (cc-switch capability)
  const switchCmd = program
    .command("switch")
    .description("Static CLI profile switching (cc-switch style) with automatic backup & restore");

  switchCmd
    .command("apply <tool>")
    .description("Bind a local CLI's global config (claude | opencode | kimi) to a subscription & model")
    .requiredOption("-s, --subscription <id>", "Subscription ID")
    .requiredOption("-m, --model <id>", "Model ID or alias")
    .option("--mode <mode>", "gateway (recommended, Keychain-safe via daemon) | direct", "gateway")
    .option("-c, --config <path>", "Custom config path")
    .action(
      async (
        tool: string,
        opts: { subscription: string; model: string; mode: string; config?: string }
      ) => {
        if (opts.mode !== "gateway" && opts.mode !== "direct") {
          console.error('Invalid mode. Use "gateway" or "direct".');
          process.exitCode = 1;
          return;
        }
        const { config } = await loadConfig(opts.config);
        const result = await applyStaticProfile(
          {
            toolId: tool,
            subscriptionId: opts.subscription,
            modelId: opts.model,
            mode: opts.mode,
          },
          {
            config,
            secretResolver: new DefaultSecretResolver(),
            toolRegistry: new ToolRegistry(),
          }
        );
        console.log(`Applied static profile to "${tool}":`);
        console.log(`  Subscription: ${result.entry.subscriptionId}`);
        console.log(`  Model:        ${result.entry.modelId}`);
        console.log(`  Mode:         ${result.entry.mode}`);
        console.log(`  Target file:  ${result.entry.targetConfigPath}`);
        if (result.entry.backupPath) {
          console.log(`  Backup:       ${result.entry.backupPath}`);
        }
        if (result.warning) {
          console.log(`  Warning:      ${result.warning}`);
        }
        if (result.entry.mode === "gateway") {
          const dStatus = await getDaemonStatus({
            host: config.daemon.host,
            port: config.daemon.port,
          });
          if (!dStatus.healthy) {
            console.log(
              "  Note: Start the daemon with `loa daemon start` so gateway static routing is active."
            );
          } else {
            console.log(
              "  Note: Restart or refresh the daemon (`loa daemon restart`) if it was already running."
            );
          }
        }
      }
    );

  switchCmd
    .command("restore <tool>")
    .description("Restore a CLI tool's original config from LOA's pre-switch backup")
    .action(async (tool: string) => {
      const res = await restoreStaticProfile(tool);
      console.log(`Restored "${res.toolId}":`);
      console.log(`  Target file: ${res.targetConfigPath}`);
      if (res.restoredFromBackup) {
        console.log(`  From backup: ${res.restoredFromBackup}`);
      } else if (res.removedCreatedFile) {
        console.log("  Action:      Removed LOA-created config file (did not exist before switch)");
      }
    });

  switchCmd
    .command("status")
    .description("List active LOA static profile bindings")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json: boolean }) => {
      const state = await loadStaticProfilesState();
      const entries = Object.values(state.profiles);
      if (opts.json) {
        console.log(
          JSON.stringify(
            entries.map(({ staticToken: _omit, ...rest }) => rest),
            null,
            2
          )
        );
        return;
      }
      if (entries.length === 0) {
        console.log("No active static profiles. All local CLIs use their native configs.");
        return;
      }
      for (const e of entries) {
        console.log(
          `- ${e.toolId}: ${e.subscriptionId} / ${e.modelId} [${e.mode}, ${e.clientProtocol}->${e.upstreamProtocol}]`
        );
        console.log(`    target: ${e.targetConfigPath}`);
        if (e.backupPath) console.log(`    backup: ${e.backupPath}`);
      }
    });

  // Runs history command
  program
    .command("runs")
    .description("List recent delegated CLI agent runs from the SQLite ledger")
    .option("-n, --limit <count>", "Max rows to show", "20")
    .option("--tool <id>", "Filter by tool ID")
    .option("-s, --subscription <id>", "Filter by subscription ID")
    .option("--json", "Output JSON", false)
    .action(
      async (opts: { limit: string; tool?: string; subscription?: string; json: boolean }) => {
        const ledger = new UsageLedger();
        const runs = await ledger.listAgentRuns({
          limit: Number(opts.limit) || 20,
          tool: opts.tool,
          subscription: opts.subscription,
        });
        if (opts.json) {
          console.log(JSON.stringify(runs, null, 2));
          return;
        }
        if (runs.length === 0) {
          console.log("No agent runs recorded yet.");
          return;
        }
        for (const r of runs) {
          console.log(
            `${r.runId}  [${r.status}]  ${r.tool}  ${r.subscription}/${r.model}  ${r.totalTokens} tok  ${r.durationMs}ms  (${r.timestamp})`
          );
          if (r.changedFiles.length > 0) {
            console.log(`  changed: ${r.changedFiles.join(", ")}`);
          }
          console.log(`  log:     ${r.logPath}`);
        }
      }
    );

  // Update check & guidance command
  program
    .command("update")
    .description("Check for newer LOA releases and display installation-specific upgrade instructions")
    .option("--check", "Only check version and exit (default)", true)
    .option("--json", "Output JSON", false)
    .action(async (opts: { check: boolean; json: boolean }) => {
      const entryFilePath = getCurrentBinScriptPath();
      const envInfo = detectInstallMethod(entryFilePath);
      const check = await checkForUpdates({ entryFilePath });

      if (opts.json) {
        console.log(JSON.stringify({ ...check, executablePath: envInfo.executablePath }, null, 2));
        return;
      }

      console.log(`LOA current version: v${check.currentVersion}`);
      console.log(`Install method:      ${check.installMethod} (${envInfo.executablePath})`);
      if (check.latestVersion) {
        console.log(`Latest version:      v${check.latestVersion} (${check.checkedSource})`);
        if (check.updateAvailable) {
          console.log(`\nUpdate available! Run:\n  ${check.upgradeCommand}`);
          if (check.releaseUrl) {
            console.log(`Release notes: ${check.releaseUrl}`);
          }
          console.log(
            "\nAfter upgrading, restart the daemon if running (`loa daemon restart`) and refresh skills (`loa sync-primary`)."
          );
        } else {
          console.log("\nYou are already on the latest version.");
        }
      } else {
        console.log(`Update check note:   ${check.error ?? "unavailable"}`);
        console.log(`Upgrade command:     ${check.upgradeCommand}`);
      }
    });

  const secretCmd = program.command("secret").description("Manage credentials in macOS Keychain");
  secretCmd
    .command("set <account>")
    .description("Store a secret value in macOS Keychain under service 'loa'")
    .option("-s, --service <service>", "Keychain service name", "loa")
    .option("-v, --value <value>", "Secret value (or pipe via stdin)")
    .action(async (account: string, opts: { service: string; value?: string }) => {
      let secretVal = opts.value;
      if (!secretVal) {
        const chunks: Buffer[] = [];
        for await (const chunk of process.stdin) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        secretVal = Buffer.concat(chunks).toString("utf8").trim();
      }
      if (!secretVal) {
        console.error("No secret value provided. Pass --value or pipe via stdin.");
        process.exitCode = 1;
        return;
      }
      await setMacKeychainSecret(opts.service, account, secretVal);
      console.log(`Stored secret in macOS Keychain: keychain:${opts.service}/${account}`);
    });

  program
    .command("sync-primary [target]")
    .description(
      "Register LOA Meta-MCP (and Dynamic Skill for Antigravity) into a primary tool (antigravity | claude-code | claude-desktop | cursor)"
    )
    .option("-t, --transport <mode>", "MCP transport: stdio | http (Streamable HTTP via daemon)")
    .option("-c, --config <path>", "Custom config path")
    .action(async (target: string | undefined, opts: { transport?: string; config?: string }) => {
      const { config, path: cfgPath } = await loadConfig(opts.config);
      const targetParsed = PrimaryToolTargetSchema.safeParse(target ?? config.primary_tool.name);
      if (!targetParsed.success) {
        console.error(
          `Unsupported primary tool "${target}". Supported: antigravity, claude-code, claude-desktop, cursor`
        );
        process.exitCode = 1;
        return;
      }

      const transportRaw = opts.transport ?? config.primary_tool.transport ?? "stdio";
      const transportParsed = PrimaryToolTransportSchema.safeParse(transportRaw);
      if (!transportParsed.success) {
        console.error(`Invalid transport "${transportRaw}". Use "stdio" or "http".`);
        process.exitCode = 1;
        return;
      }

      const toolRegistry = new ToolRegistry();
      const detectedTools = await toolRegistry.detectAll(config);

      const spawnSpec = getSelfSpawnSpec(getCurrentBinScriptPath());
      const mcpArgs = [...spawnSpec.prefixArgs, "mcp"];
      if (opts.config) {
        mcpArgs.push("--config", cfgPath);
      }

      const result = await syncPrimaryTool(targetParsed.data, config, detectedTools, {
        transport: transportParsed.data,
        command: spawnSpec.command,
        args: mcpArgs,
        timeout: 360000,
        httpUrl: `http://${config.daemon.host}:${config.daemon.port}/mcp`,
      });

      console.log(`Synced LOA with ${result.target} (${result.transport}):`);
      console.log(`  MCP config:  ${result.mcpConfigPath}`);
      if (result.backupPath) {
        console.log(`  Backup:      ${result.backupPath}`);
      }
      if (result.skillPath) {
        console.log(`  Asset Skill: ${result.skillPath}`);
      }
      if (result.transport === "http") {
        console.log(
          `  Note: Ensure LOA daemon is running (\`loa daemon start\` or \`loa daemon install-service\`).`
        );
      }
    });

  program
    .command("mcp")
    .description("Start the LOA Stdio Meta-MCP server (with embedded loopback gateway)")
    .option("-c, --config <path>", "Custom config path")
    .action(async (opts: { config?: string }) => {
      await startStdioMcpServer({ configPath: opts.config });
    });

  program
    .command("invoke-model")
    .description("Directly invoke a subscription model from the terminal (supports -s auto)")
    .option("-s, --subscription <id>", 'Subscription ID or "auto"', "auto")
    .option("-m, --model <id>", 'Model ID/alias or "auto"', "auto")
    .option("-t, --type <taskType>", "Task type: text | image_gen | web_search", "text")
    .requiredOption("-p, --prompt <prompt>", "Prompt text")
    .option("--cwd <dir>", "Working directory for relative image outputs", process.cwd())
    .option("-o, --output <path>", "Output file path for image_gen")
    .option("--size <size>", "Image size for image_gen")
    .option("-c, --config <path>", "Custom config path")
    .action(
      async (opts: {
        subscription: string;
        model: string;
        type: "text" | "image_gen" | "web_search";
        prompt: string;
        cwd?: string;
        output?: string;
        size?: string;
        config?: string;
      }) => {
        const { config } = await loadConfig(opts.config);
        const result = await invokeModelDirect(
          {
            subscription: opts.subscription,
            model: opts.model,
            taskType: opts.type,
            prompt: opts.prompt,
            cwd: opts.cwd,
            imageOptions:
              opts.output || opts.size
                ? { outputPath: opts.output, size: opts.size }
                : undefined,
          },
          {
            config,
            secretResolver: new DefaultSecretResolver(),
            ledger: new UsageLedger(),
          }
        );
        console.log(JSON.stringify(result, null, 2));
      }
    );

  program
    .command("invoke-agent")
    .description("Invoke a local CLI agent with ephemeral zero-pollution subscription binding (supports -s auto)")
    .requiredOption("--tool <id>", "CLI tool ID (opencode | kimi | claude)")
    .option("-s, --subscription <id>", 'Subscription ID or "auto"', "auto")
    .option("-m, --model <id>", 'Model ID/alias or "auto"', "auto")
    .requiredOption("-p, --prompt <prompt>", "Task prompt")
    .option("--cwd <dir>", "Working directory", process.cwd())
    .option("--permission <mode>", "read_only | workspace_write | full_auto")
    .option("-c, --config <path>", "Custom config path")
    .action(
      async (opts: {
        tool: string;
        subscription: string;
        model: string;
        prompt: string;
        cwd: string;
        permission?: "read_only" | "workspace_write" | "full_auto";
        config?: string;
      }) => {
        const { config } = await loadConfig(opts.config);
        const secretResolver = new DefaultSecretResolver();
        const ledger = new UsageLedger();
        const gateway = new LocalGatewayServer({ secretResolver, ledger });
        const toolRegistry = new ToolRegistry();
        await gateway.start(0);
        try {
          const result = await invokeAgent(
            {
              tool: opts.tool,
              subscription: opts.subscription,
              model: opts.model,
              prompt: opts.prompt,
              cwd: opts.cwd,
              permissionMode: opts.permission,
            },
            { config, secretResolver, gateway, toolRegistry, ledger }
          );
          console.log(JSON.stringify(result, null, 2));
        } finally {
          await gateway.stop();
        }
      }
    );

  return program;
}

export async function runCli(argv: string[] = process.argv): Promise<void> {
  const program = createCliProgram();
  await program.parseAsync(argv);
}
