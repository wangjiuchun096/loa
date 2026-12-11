import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDefaultDbPath, getDefaultLedgerPath } from "./paths.js";

export interface UsageRecord {
  id: string;
  timestamp: string;
  runId: string;
  kind: "model_direct" | "agent_proxy" | "static_proxy";
  subscriptionId: string;
  modelId: string;
  toolId?: string;
  protocol: string;
  status: "ok" | "error";
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  generatedImages: number;
  errorMessage?: string;
}

export interface AgentRunRecord {
  runId: string;
  timestamp: string;
  tool: string;
  subscription: string;
  model: string;
  protocol: string;
  upstreamProtocol: string;
  protocolTranslated: boolean;
  status: "succeeded" | "failed" | "timed_out";
  exitCode: number | null;
  durationMs: number;
  cwd: string;
  promptPreview: string;
  summary: string;
  changedFiles: string[];
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  failovers: number;
  autoSelected: boolean;
  routingScore?: number;
  logPath: string;
}

export interface SubscriptionLocalUsage {
  subscriptionId: string;
  requests: number;
  succeeded: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  generatedImages: number;
  lastUsedAt?: string;
}

const CURRENT_SCHEMA_VERSION = 1;

function parseJsonlRecords(raw: string): UsageRecord[] {
  const records: UsageRecord[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed) as UsageRecord);
    } catch {
      // Ignore corrupted partial lines gracefully
    }
  }
  return records;
}

function summarizeRecords(
  records: UsageRecord[],
  subscriptionId?: string
): Record<string, SubscriptionLocalUsage> {
  const map: Record<string, SubscriptionLocalUsage> = {};
  for (const rec of records) {
    if (subscriptionId && rec.subscriptionId !== subscriptionId) {
      continue;
    }
    let entry = map[rec.subscriptionId];
    if (!entry) {
      entry = {
        subscriptionId: rec.subscriptionId,
        requests: 0,
        succeeded: 0,
        failed: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        generatedImages: 0,
      };
      map[rec.subscriptionId] = entry;
    }

    entry.requests += 1;
    if (rec.status === "ok") {
      entry.succeeded += 1;
    } else {
      entry.failed += 1;
    }
    entry.inputTokens += rec.inputTokens;
    entry.outputTokens += rec.outputTokens;
    entry.totalTokens += rec.totalTokens;
    entry.generatedImages += rec.generatedImages;
    if (!entry.lastUsedAt || rec.timestamp > entry.lastUsedAt) {
      entry.lastUsedAt = rec.timestamp;
    }
  }
  return map;
}

export class UsageLedger {
  private readonly filePath: string;
  private readonly mode: "sqlite" | "jsonl";
  private db: DatabaseSync | null = null;
  private initialized = false;

  constructor(filePath?: string) {
    this.filePath = filePath ?? getDefaultDbPath();
    this.mode = this.filePath.endsWith(".jsonl") ? "jsonl" : "sqlite";
  }

  get path(): string {
    return this.filePath;
  }

  get backend(): "sqlite" | "jsonl" {
    return this.mode;
  }

  private ensureSqliteDb(): DatabaseSync {
    if (this.db && this.initialized) {
      return this.db;
    }

    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const db = new DatabaseSync(this.filePath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA synchronous = NORMAL;");

    const versionRow = db.prepare("PRAGMA user_version").get() as { user_version?: number } | undefined;
    const currentVersion = Number(versionRow?.user_version ?? 0);

    if (currentVersion < 1) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS usage_records (
          id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          run_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          subscription_id TEXT NOT NULL,
          model_id TEXT NOT NULL,
          tool_id TEXT,
          protocol TEXT NOT NULL,
          status TEXT NOT NULL,
          latency_ms INTEGER NOT NULL DEFAULT 0,
          input_tokens INTEGER NOT NULL DEFAULT 0,
          output_tokens INTEGER NOT NULL DEFAULT 0,
          total_tokens INTEGER NOT NULL DEFAULT 0,
          generated_images INTEGER NOT NULL DEFAULT 0,
          error_message TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_usage_sub_ts
          ON usage_records (subscription_id, timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_usage_ts
          ON usage_records (timestamp DESC);

        CREATE TABLE IF NOT EXISTS agent_runs (
          run_id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          tool TEXT NOT NULL,
          subscription TEXT NOT NULL,
          model TEXT NOT NULL,
          protocol TEXT NOT NULL,
          upstream_protocol TEXT NOT NULL,
          protocol_translated INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          exit_code INTEGER,
          duration_ms INTEGER NOT NULL DEFAULT 0,
          cwd TEXT NOT NULL,
          prompt_preview TEXT NOT NULL,
          summary TEXT NOT NULL,
          changed_files_json TEXT NOT NULL DEFAULT '[]',
          requests INTEGER NOT NULL DEFAULT 0,
          input_tokens INTEGER NOT NULL DEFAULT 0,
          output_tokens INTEGER NOT NULL DEFAULT 0,
          total_tokens INTEGER NOT NULL DEFAULT 0,
          failovers INTEGER NOT NULL DEFAULT 0,
          auto_selected INTEGER NOT NULL DEFAULT 0,
          routing_score REAL,
          log_path TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_agent_runs_ts
          ON agent_runs (timestamp DESC);

        CREATE TABLE IF NOT EXISTS metadata (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};
      `);
    }

    this.db = db;
    this.initialized = true;
    this.maybeImportLegacyJsonl(db);
    return db;
  }

  private maybeImportLegacyJsonl(db: DatabaseSync): void {
    const imported = db
      .prepare("SELECT value FROM metadata WHERE key = 'legacy_jsonl_imported'")
      .get() as { value?: string } | undefined;
    if (imported?.value === "1") {
      return;
    }

    const legacyCandidate =
      this.filePath === getDefaultDbPath()
        ? getDefaultLedgerPath()
        : path.join(path.dirname(this.filePath), "usage.jsonl");

    if (!fs.existsSync(legacyCandidate)) {
      return;
    }

    try {
      const raw = fs.readFileSync(legacyCandidate, "utf8");
      const records = parseJsonlRecords(raw);
      const insertStmt = db.prepare(`
        INSERT OR IGNORE INTO usage_records (
          id, timestamp, run_id, kind, subscription_id, model_id, tool_id,
          protocol, status, latency_ms, input_tokens, output_tokens,
          total_tokens, generated_images, error_message
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      db.exec("BEGIN");
      try {
        for (const rec of records) {
          insertStmt.run(
            rec.id,
            rec.timestamp,
            rec.runId,
            rec.kind,
            rec.subscriptionId,
            rec.modelId,
            rec.toolId ?? null,
            rec.protocol,
            rec.status,
            rec.latencyMs,
            rec.inputTokens,
            rec.outputTokens,
            rec.totalTokens,
            rec.generatedImages,
            rec.errorMessage ?? null
          );
        }
        db.prepare(
          "INSERT OR REPLACE INTO metadata (key, value) VALUES ('legacy_jsonl_imported', '1')"
        ).run();
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    } catch {
      // Do not fail open if legacy file is unreadable
    }
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.initialized = false;
    }
  }

  async append(record: UsageRecord): Promise<void> {
    if (this.mode === "jsonl") {
      await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
      await fsp.appendFile(this.filePath, `${JSON.stringify(record)}\n`, "utf8");
      return;
    }

    const db = this.ensureSqliteDb();
    db.prepare(`
      INSERT OR REPLACE INTO usage_records (
        id, timestamp, run_id, kind, subscription_id, model_id, tool_id,
        protocol, status, latency_ms, input_tokens, output_tokens,
        total_tokens, generated_images, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.id,
      record.timestamp,
      record.runId,
      record.kind,
      record.subscriptionId,
      record.modelId,
      record.toolId ?? null,
      record.protocol,
      record.status,
      record.latencyMs,
      record.inputTokens,
      record.outputTokens,
      record.totalTokens,
      record.generatedImages,
      record.errorMessage ?? null
    );
  }

  async readAll(): Promise<UsageRecord[]> {
    if (this.mode === "jsonl") {
      let raw: string;
      try {
        raw = await fsp.readFile(this.filePath, "utf8");
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") {
          return [];
        }
        throw err;
      }
      return parseJsonlRecords(raw);
    }

    const db = this.ensureSqliteDb();
    const rows = db
      .prepare("SELECT * FROM usage_records ORDER BY timestamp ASC")
      .all() as Array<Record<string, unknown>>;
    return rows.map(rowToUsageRecord);
  }

  async listRecentUsage(options?: {
    limit?: number;
    subscriptionId?: string;
    kind?: UsageRecord["kind"];
  }): Promise<UsageRecord[]> {
    const limit = Math.max(1, Math.min(500, options?.limit ?? 50));

    if (this.mode === "jsonl") {
      const all = await this.readAll();
      return all
        .filter((r) => (!options?.subscriptionId || r.subscriptionId === options.subscriptionId))
        .filter((r) => (!options?.kind || r.kind === options.kind))
        .reverse()
        .slice(0, limit);
    }

    const db = this.ensureSqliteDb();
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (options?.subscriptionId) {
      clauses.push("subscription_id = ?");
      params.push(options.subscriptionId);
    }
    if (options?.kind) {
      clauses.push("kind = ?");
      params.push(options.kind);
    }
    params.push(limit);

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(`SELECT * FROM usage_records ${where} ORDER BY timestamp DESC LIMIT ?`)
      .all(...params) as Array<Record<string, unknown>>;
    return rows.map(rowToUsageRecord);
  }

  async summarize(subscriptionId?: string): Promise<Record<string, SubscriptionLocalUsage>> {
    if (this.mode === "jsonl") {
      const records = await this.readAll();
      return summarizeRecords(records, subscriptionId);
    }

    const db = this.ensureSqliteDb();
    const where = subscriptionId ? "WHERE subscription_id = ?" : "";
    const sql = `
      SELECT
        subscription_id,
        COUNT(*) AS requests,
        SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS succeeded,
        SUM(CASE WHEN status != 'ok' THEN 1 ELSE 0 END) AS failed,
        COALESCE(SUM(input_tokens), 0) AS input_tokens,
        COALESCE(SUM(output_tokens), 0) AS output_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(generated_images), 0) AS generated_images,
        MAX(timestamp) AS last_used_at
      FROM usage_records
      ${where}
      GROUP BY subscription_id
    `;
    const rows = (
      subscriptionId ? db.prepare(sql).all(subscriptionId) : db.prepare(sql).all()
    ) as Array<Record<string, unknown>>;

    const map: Record<string, SubscriptionLocalUsage> = {};
    for (const row of rows) {
      const subId = String(row["subscription_id"]);
      map[subId] = {
        subscriptionId: subId,
        requests: Number(row["requests"] ?? 0),
        succeeded: Number(row["succeeded"] ?? 0),
        failed: Number(row["failed"] ?? 0),
        inputTokens: Number(row["input_tokens"] ?? 0),
        outputTokens: Number(row["output_tokens"] ?? 0),
        totalTokens: Number(row["total_tokens"] ?? 0),
        generatedImages: Number(row["generated_images"] ?? 0),
        lastUsedAt: row["last_used_at"] ? String(row["last_used_at"]) : undefined,
      };
    }
    return map;
  }

  async recordAgentRun(run: AgentRunRecord): Promise<void> {
    if (this.mode === "jsonl") {
      const runsFile = path.join(path.dirname(this.filePath), "agent-runs.jsonl");
      await fsp.mkdir(path.dirname(runsFile), { recursive: true });
      await fsp.appendFile(runsFile, `${JSON.stringify(run)}\n`, "utf8");
      return;
    }

    const db = this.ensureSqliteDb();
    db.prepare(`
      INSERT OR REPLACE INTO agent_runs (
        run_id, timestamp, tool, subscription, model, protocol, upstream_protocol,
        protocol_translated, status, exit_code, duration_ms, cwd, prompt_preview,
        summary, changed_files_json, requests, input_tokens, output_tokens,
        total_tokens, failovers, auto_selected, routing_score, log_path
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      run.runId,
      run.timestamp,
      run.tool,
      run.subscription,
      run.model,
      run.protocol,
      run.upstreamProtocol,
      run.protocolTranslated ? 1 : 0,
      run.status,
      run.exitCode,
      run.durationMs,
      run.cwd,
      run.promptPreview,
      run.summary,
      JSON.stringify(run.changedFiles),
      run.requests,
      run.inputTokens,
      run.outputTokens,
      run.totalTokens,
      run.failovers,
      run.autoSelected ? 1 : 0,
      run.routingScore ?? null,
      run.logPath
    );
  }

  async listAgentRuns(options?: {
    limit?: number;
    tool?: string;
    subscription?: string;
  }): Promise<AgentRunRecord[]> {
    const limit = Math.max(1, Math.min(200, options?.limit ?? 30));

    if (this.mode === "jsonl") {
      const runsFile = path.join(path.dirname(this.filePath), "agent-runs.jsonl");
      let raw: string;
      try {
        raw = await fsp.readFile(runsFile, "utf8");
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw err;
      }
      const runs: AgentRunRecord[] = [];
      for (const line of raw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          runs.push(JSON.parse(trimmed) as AgentRunRecord);
        } catch {
          // ignore
        }
      }
      return runs
        .filter((r) => (!options?.tool || r.tool === options.tool))
        .filter((r) => (!options?.subscription || r.subscription === options.subscription))
        .reverse()
        .slice(0, limit);
    }

    const db = this.ensureSqliteDb();
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (options?.tool) {
      clauses.push("tool = ?");
      params.push(options.tool);
    }
    if (options?.subscription) {
      clauses.push("subscription = ?");
      params.push(options.subscription);
    }
    params.push(limit);

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(`SELECT * FROM agent_runs ${where} ORDER BY timestamp DESC LIMIT ?`)
      .all(...params) as Array<Record<string, unknown>>;
    return rows.map(rowToAgentRunRecord);
  }

  async getAgentRun(runId: string): Promise<AgentRunRecord | undefined> {
    if (this.mode === "jsonl") {
      const runs = await this.listAgentRuns({ limit: 200 });
      return runs.find((r) => r.runId === runId);
    }

    const db = this.ensureSqliteDb();
    const row = db
      .prepare("SELECT * FROM agent_runs WHERE run_id = ?")
      .get(runId) as Record<string, unknown> | undefined;
    return row ? rowToAgentRunRecord(row) : undefined;
  }
}

function rowToUsageRecord(row: Record<string, unknown>): UsageRecord {
  return {
    id: String(row["id"]),
    timestamp: String(row["timestamp"]),
    runId: String(row["run_id"]),
    kind: String(row["kind"]) as UsageRecord["kind"],
    subscriptionId: String(row["subscription_id"]),
    modelId: String(row["model_id"]),
    toolId: row["tool_id"] ? String(row["tool_id"]) : undefined,
    protocol: String(row["protocol"]),
    status: String(row["status"]) as UsageRecord["status"],
    latencyMs: Number(row["latency_ms"] ?? 0),
    inputTokens: Number(row["input_tokens"] ?? 0),
    outputTokens: Number(row["output_tokens"] ?? 0),
    totalTokens: Number(row["total_tokens"] ?? 0),
    generatedImages: Number(row["generated_images"] ?? 0),
    errorMessage: row["error_message"] ? String(row["error_message"]) : undefined,
  };
}

function rowToAgentRunRecord(row: Record<string, unknown>): AgentRunRecord {
  let changedFiles: string[] = [];
  try {
    const parsed = JSON.parse(String(row["changed_files_json"] ?? "[]"));
    if (Array.isArray(parsed)) {
      changedFiles = parsed.map(String);
    }
  } catch {
    changedFiles = [];
  }

  return {
    runId: String(row["run_id"]),
    timestamp: String(row["timestamp"]),
    tool: String(row["tool"]),
    subscription: String(row["subscription"]),
    model: String(row["model"]),
    protocol: String(row["protocol"]),
    upstreamProtocol: String(row["upstream_protocol"]),
    protocolTranslated: Boolean(row["protocol_translated"]),
    status: String(row["status"]) as AgentRunRecord["status"],
    exitCode: row["exit_code"] === null || row["exit_code"] === undefined ? null : Number(row["exit_code"]),
    durationMs: Number(row["duration_ms"] ?? 0),
    cwd: String(row["cwd"]),
    promptPreview: String(row["prompt_preview"]),
    summary: String(row["summary"]),
    changedFiles,
    requests: Number(row["requests"] ?? 0),
    inputTokens: Number(row["input_tokens"] ?? 0),
    outputTokens: Number(row["output_tokens"] ?? 0),
    totalTokens: Number(row["total_tokens"] ?? 0),
    failovers: Number(row["failovers"] ?? 0),
    autoSelected: Boolean(row["auto_selected"]),
    routingScore:
      row["routing_score"] === null || row["routing_score"] === undefined
        ? undefined
        : Number(row["routing_score"]),
    logPath: String(row["log_path"]),
  };
}
