import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  expandHome,
  isAutoSelector,
  resolveModel,
  selectOptimalRoute,
  type Capability,
  type LoaConfig,
  type ModelConfig,
  type SecretResolver,
  type SubscriptionConfig,
  type UsageLedger,
} from "@loa-ai/core";
import { extractUsageFromJsonObject } from "./usage-parser.js";

export interface InvokeModelInput {
  subscription: string;
  model?: string;
  taskType: "text" | "image_gen" | "web_search";
  capability?: Capability;
  prompt: string;
  systemPrompt?: string;
  cwd?: string;
  imageOptions?: {
    size?: string;
    outputPath?: string;
    referenceImages?: string[];
  };
  timeoutSec?: number;
  enableFailover?: boolean;
}

export interface SavedArtifact {
  path: string;
  size?: string;
  bytes: number;
}

export interface RoutingSummary {
  autoSelected: boolean;
  score?: number;
  reasons?: string[];
  failovers: number;
}

export interface InvokeModelResult {
  runId: string;
  subscription: string;
  model: string;
  taskType: "text" | "image_gen" | "web_search";
  protocol: string;
  latencyMs: number;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    generatedImages: number;
  };
  text?: string;
  savedFiles?: SavedArtifact[];
  searchResults?: unknown[];
  routing?: RoutingSummary;
}

export interface DirectModelDeps {
  config: LoaConfig;
  secretResolver: SecretResolver;
  ledger: UsageLedger;
}

function resolveSubscriptionAndModel(
  config: LoaConfig,
  subscriptionId: string,
  modelOrAlias: string
): { sub: SubscriptionConfig; model: ModelConfig } {
  const sub = config.subscriptions[subscriptionId];
  if (!sub) {
    throw new Error(
      `Unknown subscription "${subscriptionId}". Available: ${Object.keys(config.subscriptions).join(", ") || "(none)"}`
    );
  }
  if (!sub.enabled) {
    throw new Error(`Subscription "${subscriptionId}" is disabled in config.`);
  }
  const model = resolveModel(sub, modelOrAlias);
  if (!model) {
    const names = sub.models.map((m) => (m.alias ? `${m.id} (${m.alias})` : m.id)).join(", ");
    throw new Error(
      `Model "${modelOrAlias}" is not configured under "${subscriptionId}". Available: ${names}`
    );
  }
  return { sub, model };
}

function guessImageExtension(contentType: string | null, urlStr?: string): string {
  const ct = (contentType ?? "").toLowerCase();
  if (ct.includes("png")) return ".png";
  if (ct.includes("webp")) return ".webp";
  if (ct.includes("jpeg") || ct.includes("jpg")) return ".jpg";
  if (urlStr) {
    try {
      const ext = path.extname(new URL(urlStr).pathname).toLowerCase();
      if ([".png", ".jpg", ".jpeg", ".webp"].includes(ext)) return ext;
    } catch {
      // ignore invalid URL
    }
  }
  return ".png";
}

function resolveOutputTarget(
  artifactDir: string,
  runId: string,
  index: number,
  total: number,
  ext: string,
  requestedOutputPath?: string,
  cwd?: string
): string {
  const resolvedCwd = cwd ? path.resolve(expandHome(cwd)) : undefined;

  if (requestedOutputPath) {
    const expanded = expandHome(requestedOutputPath);
    const resolved =
      !path.isAbsolute(expanded) && resolvedCwd
        ? path.resolve(resolvedCwd, expanded)
        : path.resolve(expanded);
    if (total === 1) {
      return resolved;
    }
    const parsed = path.parse(resolved);
    return path.join(parsed.dir, `${parsed.name}-${index + 1}${parsed.ext || ext}`);
  }

  if (resolvedCwd) {
    return path.join(resolvedCwd, "assets", `${runId}-${index + 1}${ext}`);
  }

  const dir = path.resolve(expandHome(artifactDir));
  return path.join(dir, `${runId}-${index + 1}${ext}`);
}

function isRetryableDirectError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (/\bHTTP (429|500|502|503|504)\b/.test(msg)) {
    return true;
  }
  if (/fetch failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|network|abort/i.test(msg)) {
    return true;
  }
  return false;
}

export async function invokeModelDirect(
  input: InvokeModelInput,
  deps: DirectModelDeps
): Promise<InvokeModelResult> {
  const runId = `mdl_${crypto.randomBytes(6).toString("hex")}`;
  const startedAt = Date.now();
  const timeoutMs = (input.timeoutSec ?? 120) * 1000;

  const useAuto = isAutoSelector(input.subscription) || isAutoSelector(input.model);
  const candidates: Array<{
    subscriptionId: string;
    sub: SubscriptionConfig;
    model: ModelConfig;
    score?: number;
    reasons?: string[];
  }> = [];

  if (useAuto) {
    const capability: Capability =
      input.capability ??
      (input.taskType === "image_gen"
        ? "image_gen"
        : input.taskType === "web_search"
          ? "web_search"
          : "text");
    const decision = await selectOptimalRoute(deps.config, deps.secretResolver, deps.ledger, {
      capability,
      subscription: input.subscription,
      model: input.model,
    });
    const ordered =
      input.enableFailover === false
        ? [decision.selected]
        : [decision.selected, ...decision.fallbacks];
    for (const c of ordered) {
      const sub = deps.config.subscriptions[c.subscriptionId];
      const model = sub ? resolveModel(sub, c.modelId) : undefined;
      if (sub && model) {
        candidates.push({
          subscriptionId: c.subscriptionId,
          sub,
          model,
          score: c.score,
          reasons: c.reasons,
        });
      }
    }
  } else {
    const { sub, model } = resolveSubscriptionAndModel(
      deps.config,
      input.subscription,
      input.model!
    );
    candidates.push({ subscriptionId: input.subscription, sub, model });
  }

  let failovers = 0;
  let lastError: unknown;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i]!;
    const hasMore = i < candidates.length - 1;
    try {
      const apiKey = await deps.secretResolver.resolve(candidate.sub.auth.secret_ref);
      const effectiveInput: InvokeModelInput = {
        ...input,
        subscription: candidate.subscriptionId,
        model: candidate.model.id,
      };
      const result =
        input.taskType === "image_gen"
          ? await executeImageGeneration(
              runId,
              startedAt,
              effectiveInput,
              candidate.sub,
              candidate.model,
              apiKey,
              timeoutMs,
              deps
            )
          : input.taskType === "web_search"
            ? await executeWebSearch(
                runId,
                startedAt,
                effectiveInput,
                candidate.sub,
                candidate.model,
                apiKey,
                timeoutMs,
                deps
              )
            : await executeTextGeneration(
                runId,
                startedAt,
                effectiveInput,
                candidate.sub,
                candidate.model,
                apiKey,
                timeoutMs,
                deps
              );

      if (useAuto || failovers > 0) {
        result.routing = {
          autoSelected: useAuto,
          score: candidate.score,
          reasons: candidate.reasons,
          failovers,
        };
      }
      return result;
    } catch (err) {
      lastError = err;
      if (hasMore && isRetryableDirectError(err)) {
        failovers += 1;
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Model invocation failed.");
}

async function executeTextGeneration(
  runId: string,
  startedAt: number,
  input: InvokeModelInput,
  sub: SubscriptionConfig,
  model: ModelConfig,
  apiKey: string,
  timeoutMs: number,
  deps: DirectModelDeps
): Promise<InvokeModelResult> {
  const useAnthropic =
    (model.preferred_protocol === "anthropic" && Boolean(sub.endpoints.anthropic)) ||
    (!sub.endpoints.openai && Boolean(sub.endpoints.anthropic));

  const protocol = useAnthropic ? "anthropic" : "openai";
  const baseUrl = useAnthropic ? sub.endpoints.anthropic : sub.endpoints.openai;
  if (!baseUrl) {
    throw new Error(`Subscription "${input.subscription}" has no text-capable endpoint configured.`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let url: string;
    let headers: Record<string, string>;
    let body: Record<string, unknown>;

    if (useAnthropic) {
      url = `${baseUrl.replace(/\/+$/, "")}/v1/messages`;
      headers = {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      };
      body = {
        model: model.id,
        max_tokens: model.defaults?.max_tokens ?? 4096,
        ...(input.systemPrompt ? { system: input.systemPrompt } : {}),
        messages: [{ role: "user", content: input.prompt }],
      };
    } else {
      url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
      headers = {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      };
      const messages: Array<{ role: string; content: string }> = [];
      if (input.systemPrompt) {
        messages.push({ role: "system", content: input.systemPrompt });
      }
      messages.push({ role: "user", content: input.prompt });
      body = {
        model: model.id,
        messages,
        ...(model.defaults?.max_tokens ? { max_tokens: model.defaults.max_tokens } : {}),
        ...(model.defaults?.temperature !== undefined
          ? { temperature: model.defaults.temperature }
          : {}),
      };
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}: ${rawText.slice(0, 600)}`);
    }

    const json = JSON.parse(rawText) as Record<string, unknown>;
    const usage = extractUsageFromJsonObject(json);
    const text = useAnthropic ? extractAnthropicText(json) : extractOpenAiText(json);
    const latencyMs = Date.now() - startedAt;

    await deps.ledger.append({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      runId,
      kind: "model_direct",
      subscriptionId: input.subscription,
      modelId: model.id,
      protocol,
      status: "ok",
      latencyMs,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      generatedImages: 0,
    });

    return {
      runId,
      subscription: input.subscription,
      model: model.id,
      taskType: "text",
      protocol,
      latencyMs,
      usage: { ...usage, generatedImages: 0 },
      text,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await deps.ledger.append({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      runId,
      kind: "model_direct",
      subscriptionId: input.subscription,
      modelId: model.id,
      protocol,
      status: "error",
      latencyMs: Date.now() - startedAt,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      generatedImages: 0,
      errorMessage: msg,
    });
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function extractOpenAiText(json: Record<string, unknown>): string {
  const choices = json["choices"];
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const first = choices[0] as Record<string, unknown>;
  const message = first["message"] as Record<string, unknown> | undefined;
  const content = message?.["content"];
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "object" && part && "text" in part ? String((part as { text: unknown }).text) : ""))
      .join("");
  }
  return "";
}

function extractAnthropicText(json: Record<string, unknown>): string {
  const content = json["content"];
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => typeof block === "object" && block && (block as { type?: string }).type === "text")
    .map((block) => String((block as { text?: unknown }).text ?? ""))
    .join("\n");
}

async function executeImageGeneration(
  runId: string,
  startedAt: number,
  input: InvokeModelInput,
  sub: SubscriptionConfig,
  model: ModelConfig,
  apiKey: string,
  timeoutMs: number,
  deps: DirectModelDeps
): Promise<InvokeModelResult> {
  const endpoint =
    sub.endpoints.image_gen ??
    (sub.endpoints.openai
      ? `${sub.endpoints.openai.replace(/\/+$/, "")}/images/generations`
      : undefined);
  if (!endpoint) {
    throw new Error(`Subscription "${input.subscription}" has no image_gen endpoint configured.`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const protocol = model.preferred_protocol === "volc_image" ? "volc_image" : "openai_image";

  try {
    const payload: Record<string, unknown> = {
      model: model.id,
      prompt: input.prompt,
    };
    const size = input.imageOptions?.size ?? model.defaults?.size;
    if (size) {
      payload["size"] = size;
    }
    if (input.imageOptions?.referenceImages && input.imageOptions.referenceImages.length > 0) {
      payload["image"] =
        input.imageOptions.referenceImages.length === 1
          ? input.imageOptions.referenceImages[0]
          : input.imageOptions.referenceImages;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(`Image generation HTTP ${res.status}: ${rawText.slice(0, 600)}`);
    }

    const json = JSON.parse(rawText) as Record<string, unknown>;
    const items = Array.isArray(json["data"]) ? (json["data"] as Array<Record<string, unknown>>) : [];
    if (items.length === 0) {
      throw new Error("Image generation response contained no data items.");
    }

    const savedFiles: SavedArtifact[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]!;
      const itemSize = typeof item["size"] === "string" ? item["size"] : size;

      let bytesBuf: Buffer;
      let ext = ".png";

      if (typeof item["b64_json"] === "string" && item["b64_json"].length > 0) {
        bytesBuf = Buffer.from(item["b64_json"], "base64");
      } else if (typeof item["url"] === "string" && item["url"].length > 0) {
        const imgRes = await fetch(item["url"], { signal: controller.signal });
        if (!imgRes.ok) {
          throw new Error(`Failed to download generated image (HTTP ${imgRes.status})`);
        }
        ext = guessImageExtension(imgRes.headers.get("content-type"), item["url"]);
        bytesBuf = Buffer.from(await imgRes.arrayBuffer());
      } else {
        throw new Error(`Image data item ${i} had neither url nor b64_json.`);
      }

      const outPath = resolveOutputTarget(
        deps.config.defaults.artifact_dir,
        runId,
        i,
        items.length,
        ext,
        input.imageOptions?.outputPath,
        input.cwd
      );
      await fs.mkdir(path.dirname(outPath), { recursive: true });
      await fs.writeFile(outPath, bytesBuf);
      savedFiles.push({ path: outPath, size: itemSize, bytes: bytesBuf.length });
    }

    const usage = extractUsageFromJsonObject(json);
    const rawUsage = json["usage"] as Record<string, unknown> | undefined;
    const generatedImages =
      typeof rawUsage?.["generated_images"] === "number"
        ? rawUsage["generated_images"]
        : savedFiles.length;
    const latencyMs = Date.now() - startedAt;

    await deps.ledger.append({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      runId,
      kind: "model_direct",
      subscriptionId: input.subscription,
      modelId: model.id,
      protocol,
      status: "ok",
      latencyMs,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      generatedImages,
    });

    return {
      runId,
      subscription: input.subscription,
      model: model.id,
      taskType: "image_gen",
      protocol,
      latencyMs,
      usage: { ...usage, generatedImages },
      savedFiles,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await deps.ledger.append({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      runId,
      kind: "model_direct",
      subscriptionId: input.subscription,
      modelId: model.id,
      protocol,
      status: "error",
      latencyMs: Date.now() - startedAt,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      generatedImages: 0,
      errorMessage: msg,
    });
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function executeWebSearch(
  runId: string,
  startedAt: number,
  input: InvokeModelInput,
  sub: SubscriptionConfig,
  model: ModelConfig,
  apiKey: string,
  timeoutMs: number,
  deps: DirectModelDeps
): Promise<InvokeModelResult> {
  const endpoint =
    sub.endpoints.web_search ??
    (sub.endpoints.openai ? `${sub.endpoints.openai.replace(/\/+$/, "")}/responses` : undefined);
  if (!endpoint) {
    throw new Error(`Subscription "${input.subscription}" has no web_search or openai endpoint configured.`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const protocol = "web_search";

  try {
    const isCustomSearchEndpoint = Boolean(sub.endpoints.web_search);
    const payload = isCustomSearchEndpoint
      ? { query: input.prompt, model: model.id }
      : {
          model: model.id,
          input: input.prompt,
          tools: [{ type: "web_search" }],
        };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(`Web search HTTP ${res.status}: ${rawText.slice(0, 600)}`);
    }

    const json = JSON.parse(rawText) as Record<string, unknown>;
    const usage = extractUsageFromJsonObject(json);
    const latencyMs = Date.now() - startedAt;

    let text = "";
    if (typeof json["output_text"] === "string") {
      text = json["output_text"];
    } else if (Array.isArray(json["output"])) {
      const parts: string[] = [];
      for (const item of json["output"] as Array<Record<string, unknown>>) {
        if (Array.isArray(item["content"])) {
          for (const c of item["content"] as Array<Record<string, unknown>>) {
            if (typeof c["text"] === "string") parts.push(c["text"]);
          }
        }
      }
      text = parts.join("\n").trim();
    } else if (typeof json["answer"] === "string") {
      text = json["answer"];
    } else {
      text = extractOpenAiText(json) || rawText.slice(0, 4000);
    }

    const searchResults = Array.isArray(json["results"])
      ? (json["results"] as unknown[])
      : Array.isArray(json["data"])
        ? (json["data"] as unknown[])
        : undefined;

    await deps.ledger.append({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      runId,
      kind: "model_direct",
      subscriptionId: input.subscription,
      modelId: model.id,
      protocol,
      status: "ok",
      latencyMs,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      generatedImages: 0,
    });

    return {
      runId,
      subscription: input.subscription,
      model: model.id,
      taskType: "web_search",
      protocol,
      latencyMs,
      usage: { ...usage, generatedImages: 0 },
      text,
      ...(searchResults ? { searchResults } : {}),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await deps.ledger.append({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      runId,
      kind: "model_direct",
      subscriptionId: input.subscription,
      modelId: model.id,
      protocol,
      status: "error",
      latencyMs: Date.now() - startedAt,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      generatedImages: 0,
      errorMessage: msg,
    });
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
