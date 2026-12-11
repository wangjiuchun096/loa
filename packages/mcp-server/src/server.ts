import type http from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  CapabilitySchema,
  DefaultSecretResolver,
  LOA_VERSION,
  PermissionModeSchema,
  UsageLedger,
  getQuotaSummaries,
  loadConfig,
  type LoaConfig,
  type SecretResolver,
} from "@loa-ai/core";
import { LocalGatewayServer, invokeModelDirect } from "@loa-ai/gateway";
import { ToolRegistry, invokeAgent } from "@loa-ai/runner";

export interface LoaMcpServerOptions {
  configPath?: string;
  secretResolver?: SecretResolver;
  ledger?: UsageLedger;
  toolRegistry?: ToolRegistry;
  gateway?: LocalGatewayServer;
}

export interface LoaMcpRuntime {
  server: McpServer;
  gateway: LocalGatewayServer;
  close(): Promise<void>;
}

function formatJsonResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function formatErrorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ error: message }, null, 2),
      },
    ],
  };
}

export function createLoaMcpRuntime(options: LoaMcpServerOptions = {}): LoaMcpRuntime {
  const secretResolver = options.secretResolver ?? new DefaultSecretResolver();
  const ledger = options.ledger ?? new UsageLedger();
  const toolRegistry = options.toolRegistry ?? new ToolRegistry();
  const gateway = options.gateway ?? new LocalGatewayServer({ secretResolver, ledger });

  const server = new McpServer({
    name: "loa",
    version: LOA_VERSION,
  });

  const getFreshConfig = async (): Promise<LoaConfig> => {
    const { config } = await loadConfig(options.configPath);
    return config;
  };

  server.registerTool(
    "list_capabilities",
    {
      title: "List LOA Capabilities",
      description:
        "List available local AI subscriptions, models (with capabilities & aliases), and installed local CLI tools without exposing secrets. Set include_quota=true to fetch quota summaries in the same call.",
      inputSchema: {
        capability: CapabilitySchema.optional().describe(
          "Optional capability filter: text, coding, image_gen, video_gen, or web_search"
        ),
        include_unavailable: z
          .boolean()
          .optional()
          .default(false)
          .describe("Include disabled subscriptions, missing credentials, or uninstalled CLI tools"),
        include_quota: z
          .boolean()
          .optional()
          .default(false)
          .describe("Also include live/estimated quota summaries in this single read-only call"),
      },
      annotations: {
        title: "List LOA Capabilities",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ capability, include_unavailable, include_quota }) => {
      try {
        const config = await getFreshConfig();
        const subscriptions = [];

        for (const [subId, sub] of Object.entries(config.subscriptions)) {
          const secretCheck = await secretResolver.check(sub.auth.secret_ref);
          const status = !sub.enabled
            ? "disabled"
            : secretCheck.available
              ? "ready"
              : "missing_secret";

          if (!include_unavailable && status !== "ready") {
            continue;
          }

          const models = sub.models
            .filter((m) => !capability || m.capabilities.includes(capability))
            .map((m) => ({
              id: m.id,
              alias: m.alias,
              capabilities: m.capabilities,
              preferred_protocol: m.preferred_protocol,
              context_window: m.context_window,
            }));

          if (capability && models.length === 0) {
            continue;
          }

          subscriptions.push({
            id: subId,
            display_name: sub.display_name,
            provider_type: sub.provider_type,
            status,
            secret_status: secretCheck.detail,
            protocols: Object.keys(sub.endpoints),
            models,
          });
        }

        const detectedTools = await toolRegistry.detectAll(config);
        const tools = detectedTools
          .filter((t) => include_unavailable || t.installed)
          .map((t) => ({
            id: t.id,
            status: t.installed ? "ready" : "unavailable",
            version: t.version,
            supported_protocols: t.supportedProtocols,
            error: t.error,
          }));

        if (include_quota) {
          const quotas = await getQuotaSummaries(config, secretResolver, ledger, {
            refresh: false,
          });
          return formatJsonResult({ subscriptions, tools, quotas });
        }

        return formatJsonResult({ subscriptions, tools });
      } catch (err) {
        return formatErrorResult(err);
      }
    }
  );

  server.registerTool(
    "get_quota_summary",
    {
      title: "Get Subscription Quota Summary",
      description:
        "Inspect remaining quota (official exact API/CLI data for MiniMax Token Plan and Volcengine Agent Plan, plus local gateway usage counters) for configured AI subscriptions.",
      inputSchema: {
        subscription: z
          .string()
          .optional()
          .describe("Optional subscription ID to filter; omit to inspect all configured subscriptions"),
        refresh: z
          .boolean()
          .optional()
          .default(false)
          .describe("Bypass short cache and fetch live remote quota API when supported"),
      },
      annotations: {
        title: "Get Subscription Quota Summary",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ subscription, refresh }) => {
      try {
        const config = await getFreshConfig();
        const summaries = await getQuotaSummaries(config, secretResolver, ledger, {
          subscription,
          refresh,
        });
        return formatJsonResult({ quotas: summaries });
      } catch (err) {
        return formatErrorResult(err);
      }
    }
  );

  server.registerTool(
    "invoke_model",
    {
      title: "Invoke Subscription Model",
      description:
        'Directly invoke a subscription model (text reasoning or image_gen like Volcengine Seedream) without spinning up a full coding agent CLI. Pass subscription="auto" (and omit model or pass "auto") for quota-aware smart routing with automatic failover. For image_gen in a workspace, ALWAYS pass cwd and image_options.output_path pointing inside the active project directory.',
      inputSchema: {
        subscription: z
          .string()
          .min(1)
          .default("auto")
          .describe('Subscription ID from config (e.g. volc-agent-plan), or "auto" for quota-aware selection'),
        model: z
          .string()
          .min(1)
          .optional()
          .describe('Model ID or alias under the subscription, or omit/"auto" when subscription is "auto"'),
        task_type: z.enum(["text", "image_gen", "web_search"]).describe("Direct invocation modality"),
        prompt: z.string().min(1).describe("Prompt text"),
        system_prompt: z.string().optional().describe("Optional system prompt for text tasks"),
        cwd: z
          .string()
          .optional()
          .describe(
            "Active workspace project directory. Used to resolve relative image_options.output_path or save generated images under <cwd>/assets/ instead of ~/.loa/artifacts."
          ),
        image_options: z
          .object({
            size: z.string().optional().describe("Resolution, e.g. 1024x1024 or 2048x2048"),
            output_path: z
              .string()
              .optional()
              .describe(
                "Destination file path for generated image (RECOMMENDED: pass a path inside the active workspace project, e.g. assets/icon.png or an absolute path in the project)."
              ),
            reference_images: z
              .array(z.string())
              .optional()
              .describe("Optional reference image URLs/data for image-to-image"),
          })
          .optional(),
        timeout_sec: z.number().int().min(5).max(600).optional(),
        enable_failover: z
          .boolean()
          .optional()
          .describe("When auto-routing, automatically fail over to backup subscriptions on 429/5xx (default: true)"),
      },
      annotations: {
        title: "Invoke Subscription Model",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const config = await getFreshConfig();
        const result = await invokeModelDirect(
          {
            subscription: args.subscription,
            model: args.model,
            taskType: args.task_type,
            prompt: args.prompt,
            systemPrompt: args.system_prompt,
            cwd: args.cwd,
            imageOptions: args.image_options
              ? {
                  size: args.image_options.size,
                  outputPath: args.image_options.output_path,
                  referenceImages: args.image_options.reference_images,
                }
              : undefined,
            timeoutSec: args.timeout_sec,
            enableFailover: args.enable_failover,
          },
          { config, secretResolver, ledger }
        );
        return formatJsonResult(result);
      } catch (err) {
        return formatErrorResult(err);
      }
    }
  );

  server.registerTool(
    "invoke_agent",
    {
      title: "Invoke Local CLI Agent",
      description:
        'Dynamically assemble a tool x subscription x model combination and execute a local CLI coding agent (opencode, kimi, or claude) in process-level isolation with zero global config pollution. Pass subscription="auto" (and omit model or pass "auto") for quota-aware selection with automatic gateway failover and cross-protocol translation.',
      inputSchema: {
        tool: z.string().min(1).describe("Local CLI tool ID: opencode, kimi, or claude"),
        subscription: z
          .string()
          .min(1)
          .default("auto")
          .describe('Subscription ID (e.g. minimax-token-plan), or "auto" for quota-aware smart routing'),
        model: z
          .string()
          .min(1)
          .optional()
          .describe('Model ID or alias under that subscription, or omit/"auto" when subscription is "auto"'),
        prompt: z.string().min(1).describe("Task instruction for the child coding agent"),
        cwd: z.string().min(1).describe("Target workspace directory path"),
        permission_mode: PermissionModeSchema.optional().describe(
          "Execution permission mode: read_only, workspace_write (default), or full_auto"
        ),
        timeout_sec: z.number().int().min(10).max(3600).optional(),
        extra_files: z.array(z.string()).optional().describe("Optional context file paths"),
        enable_failover: z
          .boolean()
          .optional()
          .describe("When auto-routing, enable gateway failover to backup subscriptions on 429/5xx (default: true)"),
      },
      annotations: {
        title: "Invoke Local CLI Agent",
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const config = await getFreshConfig();
        const result = await invokeAgent(
          {
            tool: args.tool,
            subscription: args.subscription,
            model: args.model,
            prompt: args.prompt,
            cwd: args.cwd,
            permissionMode: args.permission_mode,
            timeoutSec: args.timeout_sec,
            extraFiles: args.extra_files,
            enableFailover: args.enable_failover,
          },
          { config, secretResolver, gateway, toolRegistry, ledger }
        );
        return formatJsonResult(result);
      } catch (err) {
        return formatErrorResult(err);
      }
    }
  );

  return {
    server,
    gateway,
    async close() {
      await gateway.stop();
      await server.close();
    },
  };
}

export async function startStdioMcpServer(options: LoaMcpServerOptions = {}): Promise<void> {
  const runtime = createLoaMcpRuntime(options);
  await runtime.gateway.start(0);

  const transport = new StdioServerTransport();
  await runtime.server.connect(transport);

  const shutdown = async () => {
    await runtime.close().catch(() => undefined);
    process.exit(0);
  };

  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

/**
 * Create a Node.js HTTP request handler implementing the MCP Streamable HTTP transport (`/mcp`),
 * sharing the daemon's gateway, ledger, secret resolver, and tool registry across concurrent primary tools.
 */
export function createStreamableHttpMcpHandler(
  options: LoaMcpServerOptions = {}
): (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void> {
  const sharedSecretResolver = options.secretResolver ?? new DefaultSecretResolver();
  const sharedLedger = options.ledger ?? new UsageLedger();
  const sharedToolRegistry = options.toolRegistry ?? new ToolRegistry();
  const sharedGateway =
    options.gateway ??
    new LocalGatewayServer({ secretResolver: sharedSecretResolver, ledger: sharedLedger });

  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const runtime = createLoaMcpRuntime({
      configPath: options.configPath,
      secretResolver: sharedSecretResolver,
      ledger: sharedLedger,
      toolRegistry: sharedToolRegistry,
      gateway: sharedGateway,
    });

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on("close", () => {
      void transport.close().catch(() => undefined);
      void runtime.server.close().catch(() => undefined);
    });

    await runtime.server.connect(transport);
    await transport.handleRequest(req, res);
  };
}
