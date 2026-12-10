import fs from "node:fs/promises";
import path from "node:path";
import { getDefaultLedgerPath } from "./paths.js";

export interface UsageRecord {
  id: string;
  timestamp: string;
  runId: string;
  kind: "model_direct" | "agent_proxy";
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

export class UsageLedger {
  private readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath = filePath ?? getDefaultLedgerPath();
  }

  get path(): string {
    return this.filePath;
  }

  async append(record: UsageRecord): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.appendFile(this.filePath, `${JSON.stringify(record)}\n`, "utf8");
  }

  async readAll(): Promise<UsageRecord[]> {
    let raw: string;
    try {
      raw = await fs.readFile(this.filePath, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw err;
    }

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

  async summarize(subscriptionId?: string): Promise<Record<string, SubscriptionLocalUsage>> {
    const records = await this.readAll();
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
}
