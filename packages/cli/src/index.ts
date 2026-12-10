import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import {
  CapabilitySchema,
  DefaultSecretResolver,
  UsageLedger,
  configExists,
  expandHome,
  generateDefaultConfigYaml,
  getDefaultConfigPath,
  getQuotaSummaries,
  loadConfig,
  selectOptimalRoute,
  setMacKeychainSecret,
} from "@loa-ai/core";
import { LocalGatewayServer, invokeModelDirect } from "@loa-ai/gateway";
import { ToolRegistry, invokeAgent } from "@loa-ai/runner";
import { startStdioMcpServer, syncAntigravityPrimary } from "@loa-ai/mcp-server";

function getCurrentBinScriptPath(): string {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(thisDir, "bin.js");
}

export function createCliProgram(): Command {
  const program = new Command();
  program
    .name("loa")
    .description("LOA (Leader of AI) — Local AI asset control plane & unified dispatch layer")
    .version("0.1.5");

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
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, generateDefaultConfigYaml(), "utf8");
      console.log(`Created LOA config at: ${targetPath}`);
      console.log("Next steps:");
      console.log("  1. Set your API keys via env vars or `loa secret set <name>` (macOS Keychain)");
      console.log("  2. Review model IDs in config.yaml");
      console.log("  3. Run `loa doctor` to verify subscriptions and local CLIs");
      console.log("  4. Run `loa sync-primary antigravity` to empower Antigravity");
    });

  program
    .command("doctor")
    .description("Check config, credential availability, local CLI tools, and primary tool sync")
    .option("-c, --config <path>", "Custom config path")
    .option("--json", "Output JSON report", false)
    .action(async (opts: { config?: string; json: boolean }) => {
      const secretResolver = new DefaultSecretResolver();
      const toolRegistry = new ToolRegistry();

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

      const tools = await toolRegistry.detectAll(config);
      const mcpConfigPath = path.resolve(expandHome(config.primary_tool.mcp_config_path));
      const skillPath = path.resolve(expandHome(config.primary_tool.skill_path));
      let mcpSynced = false;
      let skillSynced = false;

      try {
        const raw = await fs.readFile(mcpConfigPath, "utf8");
        const parsed = JSON.parse(raw) as { mcpServers?: Record<string, unknown> };
        mcpSynced = Boolean(parsed?.mcpServers?.["loa"]);
      } catch {
        mcpSynced = false;
      }

      try {
        await fs.access(skillPath);
        skillSynced = true;
      } catch {
        skillSynced = false;
      }

      const report = {
        config_path: cfgPath,
        node_version: process.version,
        subscriptions: subChecks,
        tools,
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

      console.log(`LOA Doctor — config: ${cfgPath} (Node ${process.version})\n`);
      console.log("Subscriptions:");
      for (const s of subChecks) {
        const mark = !s.enabled ? "[OFF]" : s.secret_available ? "[OK] " : "[ERR]";
        console.log(`  ${mark} ${s.id} (${s.display_name}) — ${s.secret_detail} (${s.models} models)`);
      }

      console.log("\nLocal CLI Tools:");
      for (const t of tools) {
        const mark = t.installed ? "[OK] " : "[MISS]";
        const info = t.installed
          ? `${t.binaryPath} (${t.version ?? "version unknown"})`
          : (t.error ?? "not found");
        console.log(`  ${mark} ${t.id} — ${info}`);
      }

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
    .description("Register LOA Meta-MCP and Dynamic Asset Skill into your primary tool (default: antigravity)")
    .option("-c, --config <path>", "Custom config path")
    .action(async (target: string | undefined, opts: { config?: string }) => {
      const { config, path: cfgPath } = await loadConfig(opts.config);
      const resolvedTarget = target ?? config.primary_tool.name;
      if (resolvedTarget !== "antigravity") {
        console.error(`Unsupported primary tool "${resolvedTarget}". Phase 1 supports: antigravity`);
        process.exitCode = 1;
        return;
      }

      const toolRegistry = new ToolRegistry();
      const detectedTools = await toolRegistry.detectAll(config);

      const binPath = getCurrentBinScriptPath();
      const mcpArgs = [binPath, "mcp"];
      if (opts.config) {
        mcpArgs.push("--config", cfgPath);
      }

      const result = await syncAntigravityPrimary(config, detectedTools, {
        command: process.execPath,
        args: mcpArgs,
        timeout: 360000,
      });

      console.log("Synced LOA with Antigravity:");
      console.log(`  MCP config:  ${result.mcpConfigPath}`);
      if (result.backupPath) {
        console.log(`  Backup:      ${result.backupPath}`);
      }
      console.log(`  Asset Skill: ${result.skillPath}`);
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
    .option("-t, --type <taskType>", "Task type: text | image_gen", "text")
    .requiredOption("-p, --prompt <prompt>", "Prompt text")
    .option("--cwd <dir>", "Working directory for relative image outputs", process.cwd())
    .option("-o, --output <path>", "Output file path for image_gen")
    .option("--size <size>", "Image size for image_gen")
    .option("-c, --config <path>", "Custom config path")
    .action(
      async (opts: {
        subscription: string;
        model: string;
        type: "text" | "image_gen";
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
