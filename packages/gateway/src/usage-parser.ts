export interface ParsedTokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

function toInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.trunc(value)
    : 0;
}

export function extractUsageFromJsonObject(obj: unknown): ParsedTokenUsage {
  if (!obj || typeof obj !== "object") {
    return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  }
  const record = obj as Record<string, unknown>;
  const usage =
    (record["usage"] as Record<string, unknown> | undefined) ??
    ((record["message"] as Record<string, unknown> | undefined)?.["usage"] as
      | Record<string, unknown>
      | undefined);

  if (!usage || typeof usage !== "object") {
    return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  }

  const inputTokens = toInt(usage["prompt_tokens"]) || toInt(usage["input_tokens"]);
  const outputTokens = toInt(usage["completion_tokens"]) || toInt(usage["output_tokens"]);
  const totalTokens = toInt(usage["total_tokens"]) || inputTokens + outputTokens;

  return { inputTokens, outputTokens, totalTokens };
}

export function extractUsageFromSseBuffer(sseText: string): ParsedTokenUsage {
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;

  for (const rawLine of sseText.split("\n")) {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;

    try {
      const parsed = JSON.parse(payload) as Record<string, unknown>;
      const u = extractUsageFromJsonObject(parsed);
      if (u.inputTokens > 0) inputTokens = Math.max(inputTokens, u.inputTokens);
      if (u.outputTokens > 0) outputTokens = Math.max(outputTokens, u.outputTokens);
      if (u.totalTokens > 0) totalTokens = Math.max(totalTokens, u.totalTokens);
    } catch {
      // Ignore non-JSON SSE data frames
    }
  }

  if (totalTokens === 0 && (inputTokens > 0 || outputTokens > 0)) {
    totalTokens = inputTokens + outputTokens;
  }

  return { inputTokens, outputTokens, totalTokens };
}
