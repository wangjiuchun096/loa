import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  DefaultSecretResolver,
  LoaConfigSchema,
  UsageLedger,
  generateDefaultConfigYaml,
} from "@loa-ai/core";
import { ToolRegistry } from "@loa-ai/runner";
import { createLoaMcpRuntime, syncAntigravityPrimary, syncPrimaryTool } from "../src/index.js";

describe("@loa-ai/mcp-server", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("merges mcp_config.json non-destructively with backup and generates SKILL.md", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-sync-test-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const mcpPath = path.join(tmpDir, "mcp_config.json");
    const skillPath = path.join(tmpDir, "skills", "loa-assets", "SKILL.md");

    await fs.writeFile(
      mcpPath,
      JSON.stringify({ mcpServers: { existing: { command: "echo", args: ["hi"] } } }),
      "utf8"
    );

    const config = LoaConfigSchema.parse({
      version: 1,
      subscriptions: {
        "volc-agent-plan": {
          display_name: "火山引擎 Agent Plan",
          provider_type: "volcengine_ark",
          auth: { secret_ref: "env:VOLC_KEY" },
          endpoints: { openai: "https://ark.cn-beijing.volces.com/api/v3" },
          models: [{ id: "doubao-seed-2-0-code", capabilities: ["coding"] }],
        },
      },
      primary_tool: {
        name: "antigravity",
        mcp_config_path: mcpPath,
        skill_path: skillPath,
      },
    });

    const res = await syncAntigravityPrimary(
      config,
      [
        {
          id: "opencode",
          installed: true,
          binaryPath: "/usr/bin/opencode",
          version: "opencode v2.4.1",
          supportedProtocols: ["openai", "anthropic"],
        },
      ],
      { command: "/path/to/node", args: ["/path/to/bin.js", "mcp"] }
    );

    expect(res.backupPath).toBeDefined();
    const merged = JSON.parse(await fs.readFile(mcpPath, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(merged.mcpServers["existing"]).toBeDefined();
    expect(merged.mcpServers["loa"]).toEqual({
      command: "/path/to/node",
      args: ["/path/to/bin.js", "mcp"],
      disabled: false,
    });

    const skill = await fs.readFile(skillPath, "utf8");
    expect(skill).toContain("name: loa-assets");
    expect(skill).toContain("volc-agent-plan");
    expect(skill).toContain("opencode");
    expect(skill).toContain("claude");
    expect(skill).toContain('subscription: "auto"');
    expect(skill).not.toContain("VOLC_KEY");
  });

  it("exposes all 4 Meta-MCP tools and answers list_capabilities & get_quota_summary", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-mcp-rpc-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const cfgPath = path.join(tmpDir, "config.yaml");
    await fs.writeFile(
      cfgPath,
      generateDefaultConfigYaml()
        .replace("keychain:loa/minimax-token-plan", "env:MINIMAX_TOKEN_PLAN_KEY")
        .replace("keychain:loa/volc-agent-plan", "env:VOLC_AGENT_PLAN_KEY")
        .replace('source: "volc_arkcli"', 'source: "local_ledger"'),
      "utf8"
    );

    const runtime = createLoaMcpRuntime({
      configPath: cfgPath,
      secretResolver: new DefaultSecretResolver({ VOLC_AGENT_PLAN_KEY: "test-volc-key" }),
      ledger: new UsageLedger(path.join(tmpDir, "usage.jsonl")),
      toolRegistry: new ToolRegistry([]),
    });
    cleanups.push(() => runtime.close());

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await runtime.server.connect(serverTransport);

    const client = new Client({ name: "test-client", version: "0.0.1" });
    await client.connect(clientTransport);
    cleanups.push(() => client.close());

    const listed = await client.listTools();
    const toolNames = listed.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      "get_quota_summary",
      "invoke_agent",
      "invoke_model",
      "list_capabilities",
    ]);

    const listCapTool = listed.tools.find((t) => t.name === "list_capabilities");
    const quotaTool = listed.tools.find((t) => t.name === "get_quota_summary");
    expect(listCapTool?.annotations?.readOnlyHint).toBe(true);
    expect(quotaTool?.annotations?.readOnlyHint).toBe(true);

    const capRes = await client.callTool({
      name: "list_capabilities",
      arguments: { include_unavailable: false, include_quota: true },
    });
    const capText = (capRes.content as Array<{ text: string }>)[0]!.text;
    const capJson = JSON.parse(capText) as {
      subscriptions: Array<{ id: string }>;
      quotas: Array<{ subscriptionId: string }>;
    };
    expect(capJson.subscriptions.map((s) => s.id)).toEqual(["volc-agent-plan"]);
    expect(capJson.quotas.some((q) => q.subscriptionId === "volc-agent-plan")).toBe(true);
    expect(capText).not.toContain("test-volc-key");

    const quotaRes = await client.callTool({
      name: "get_quota_summary",
      arguments: { subscription: "volc-agent-plan" },
    });
    const quotaJson = JSON.parse((quotaRes.content as Array<{ text: string }>)[0]!.text) as {
      quotas: Array<{ subscriptionId: string; accuracy: string }>;
    };
    expect(quotaJson.quotas[0]?.subscriptionId).toBe("volc-agent-plan");
    expect(quotaJson.quotas[0]?.accuracy).toBe("local_estimated");
  });

  it("syncs multi-primary tools (cursor / claude-code) with Streamable HTTP transport", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "loa-multi-primary-"));
    cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const cursorMcpPath = path.join(tmpDir, "cursor-mcp.json");
    const config = LoaConfigSchema.parse({
      version: 1,
      daemon: { host: "127.0.0.1", port: 4318, static_routes_enabled: true },
    });

    const res = await syncPrimaryTool("cursor", config, [], {
      transport: "http",
      httpUrl: "http://127.0.0.1:4318/mcp",
      mcpConfigPathOverride: cursorMcpPath,
    });

    expect(res.target).toBe("cursor");
    expect(res.transport).toBe("http");
    expect(res.skillPath).toBeUndefined();
    const written = JSON.parse(await fs.readFile(cursorMcpPath, "utf8")) as {
      mcpServers: { loa: { type: string; url: string } };
    };
    expect(written.mcpServers.loa).toEqual({
      type: "http",
      url: "http://127.0.0.1:4318/mcp",
    });
  });
});
