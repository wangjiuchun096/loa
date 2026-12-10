import crypto from "node:crypto";
import type { WireProtocol } from "@loa-ai/core";
import { extractUsageFromJsonObject, type ParsedTokenUsage } from "./usage-parser.js";

export interface TranslatedRequest {
  upstreamSuffix: string;
  body: Buffer;
  stream: boolean;
}

export interface StreamTranslationState {
  processChunk(chunkText: string): string[];
  finalize(): { chunks: string[]; usage: ParsedTokenUsage };
}

export interface ProtocolTranslator {
  readonly from: WireProtocol;
  readonly to: WireProtocol;
  translateRequest(
    rawBody: Buffer,
    upstreamSuffix: string,
    lockedModelId: string
  ): TranslatedRequest;
  translateJsonResponse(
    rawBody: Buffer,
    lockedModelId: string
  ): { body: Buffer; usage: ParsedTokenUsage };
  createStreamTranslator(lockedModelId: string): StreamTranslationState;
}

function safeParseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return { _raw: raw };
    }
  }
  return {};
}

function stringifyAnthropicToolResultContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "text" in item) {
          return String((item as { text?: unknown }).text ?? "");
        }
        return JSON.stringify(item);
      })
      .join("\n");
  }
  if (content === undefined || content === null) return "";
  return JSON.stringify(content);
}

function mapOpenAiFinishReasonToAnthropic(reason: unknown): string {
  if (reason === "length") return "max_tokens";
  if (reason === "tool_calls" || reason === "function_call") return "tool_use";
  return "end_turn";
}

function mapAnthropicStopReasonToOpenAi(reason: unknown): string {
  if (reason === "max_tokens") return "length";
  if (reason === "tool_use") return "tool_calls";
  return "stop";
}

function splitPathAndQuery(suffix: string): { pathname: string; query: string } {
  const qIdx = suffix.indexOf("?");
  if (qIdx === -1) return { pathname: suffix, query: "" };
  return { pathname: suffix.slice(0, qIdx), query: suffix.slice(qIdx) };
}

function formatAnthropicSseEvent(eventName: string, payload: Record<string, unknown>): string {
  return `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export class AnthropicToOpenAiTranslator implements ProtocolTranslator {
  readonly from: WireProtocol = "anthropic";
  readonly to: WireProtocol = "openai";

  translateRequest(
    rawBody: Buffer,
    upstreamSuffix: string,
    lockedModelId: string
  ): TranslatedRequest {
    const { query } = splitPathAndQuery(upstreamSuffix);
    const parsed = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;

    const openAiMessages: Array<Record<string, unknown>> = [];

    // System prompt (string or array of text blocks)
    const system = parsed["system"];
    if (typeof system === "string" && system.length > 0) {
      openAiMessages.push({ role: "system", content: system });
    } else if (Array.isArray(system)) {
      const sysText = system
        .filter((b) => b && typeof b === "object" && (b as { type?: string }).type === "text")
        .map((b) => String((b as { text?: unknown }).text ?? ""))
        .join("\n");
      if (sysText.length > 0) {
        openAiMessages.push({ role: "system", content: sysText });
      }
    }

    const messages = Array.isArray(parsed["messages"])
      ? (parsed["messages"] as Array<Record<string, unknown>>)
      : [];

    for (const msg of messages) {
      const role = String(msg["role"] ?? "user");
      const content = msg["content"];

      if (typeof content === "string") {
        openAiMessages.push({ role, content });
        continue;
      }

      if (!Array.isArray(content)) {
        openAiMessages.push({ role, content: "" });
        continue;
      }

      if (role === "assistant") {
        const textParts: string[] = [];
        const toolCalls: Array<Record<string, unknown>> = [];

        for (const block of content as Array<Record<string, unknown>>) {
          if (!block || typeof block !== "object") continue;
          if (block["type"] === "text" && typeof block["text"] === "string") {
            textParts.push(block["text"]);
          } else if (block["type"] === "tool_use") {
            toolCalls.push({
              id: String(block["id"] ?? `call_${crypto.randomBytes(6).toString("hex")}`),
              type: "function",
              function: {
                name: String(block["name"] ?? ""),
                arguments: JSON.stringify(block["input"] ?? {}),
              },
            });
          }
        }

        const assistantMsg: Record<string, unknown> = {
          role: "assistant",
          content: textParts.length > 0 ? textParts.join("\n") : toolCalls.length > 0 ? null : "",
        };
        if (toolCalls.length > 0) {
          assistantMsg["tool_calls"] = toolCalls;
        }
        openAiMessages.push(assistantMsg);
        continue;
      }

      // User role: separate tool_result blocks into OpenAI tool messages
      const nonToolBlocks: Array<Record<string, unknown>> = [];
      for (const block of content as Array<Record<string, unknown>>) {
        if (!block || typeof block !== "object") continue;
        if (block["type"] === "tool_result") {
          openAiMessages.push({
            role: "tool",
            tool_call_id: String(block["tool_use_id"] ?? ""),
            content: stringifyAnthropicToolResultContent(block["content"]),
          });
        } else if (block["type"] === "text") {
          nonToolBlocks.push({ type: "text", text: String(block["text"] ?? "") });
        } else if (block["type"] === "image") {
          const source = block["source"] as Record<string, unknown> | undefined;
          if (source?.["type"] === "base64" && typeof source["data"] === "string") {
            const mediaType = String(source["media_type"] ?? "image/png");
            nonToolBlocks.push({
              type: "image_url",
              image_url: { url: `data:${mediaType};base64,${source["data"]}` },
            });
          } else if (source?.["type"] === "url" && typeof source["url"] === "string") {
            nonToolBlocks.push({
              type: "image_url",
              image_url: { url: source["url"] },
            });
          }
        }
      }

      if (nonToolBlocks.length > 0) {
        const allText = nonToolBlocks.every((b) => b["type"] === "text");
        openAiMessages.push({
          role: "user",
          content: allText
            ? nonToolBlocks.map((b) => String(b["text"] ?? "")).join("\n")
            : nonToolBlocks,
        });
      }
    }

    const stream = Boolean(parsed["stream"]);
    const openAiBody: Record<string, unknown> = {
      model: lockedModelId,
      messages: openAiMessages,
      stream,
    };

    if (stream) {
      openAiBody["stream_options"] = { include_usage: true };
    }
    if (typeof parsed["max_tokens"] === "number") {
      openAiBody["max_tokens"] = parsed["max_tokens"];
    }
    if (typeof parsed["temperature"] === "number") {
      openAiBody["temperature"] = parsed["temperature"];
    }
    if (typeof parsed["top_p"] === "number") {
      openAiBody["top_p"] = parsed["top_p"];
    }
    if (Array.isArray(parsed["stop_sequences"]) && parsed["stop_sequences"].length > 0) {
      openAiBody["stop"] = parsed["stop_sequences"];
    }

    if (Array.isArray(parsed["tools"]) && parsed["tools"].length > 0) {
      openAiBody["tools"] = (parsed["tools"] as Array<Record<string, unknown>>).map((tool) => ({
        type: "function",
        function: {
          name: String(tool["name"] ?? ""),
          ...(typeof tool["description"] === "string" ? { description: tool["description"] } : {}),
          parameters: tool["input_schema"] ?? { type: "object", properties: {} },
        },
      }));
    }

    const toolChoice = parsed["tool_choice"] as Record<string, unknown> | undefined;
    if (toolChoice && typeof toolChoice === "object") {
      if (toolChoice["type"] === "auto") {
        openAiBody["tool_choice"] = "auto";
      } else if (toolChoice["type"] === "any") {
        openAiBody["tool_choice"] = "required";
      } else if (toolChoice["type"] === "none") {
        openAiBody["tool_choice"] = "none";
      } else if (toolChoice["type"] === "tool" && typeof toolChoice["name"] === "string") {
        openAiBody["tool_choice"] = {
          type: "function",
          function: { name: toolChoice["name"] },
        };
      }
    }

    return {
      upstreamSuffix: `/chat/completions${query}`,
      body: Buffer.from(JSON.stringify(openAiBody), "utf8"),
      stream,
    };
  }

  translateJsonResponse(
    rawBody: Buffer,
    lockedModelId: string
  ): { body: Buffer; usage: ParsedTokenUsage } {
    const json = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
    const usage = extractUsageFromJsonObject(json);

    const choices = Array.isArray(json["choices"])
      ? (json["choices"] as Array<Record<string, unknown>>)
      : [];
    const first = choices[0];
    const message = (first?.["message"] as Record<string, unknown> | undefined) ?? {};
    const finishReason = first?.["finish_reason"];

    const contentBlocks: Array<Record<string, unknown>> = [];
    const msgContent = message["content"];
    if (typeof msgContent === "string" && msgContent.length > 0) {
      contentBlocks.push({ type: "text", text: msgContent });
    } else if (Array.isArray(msgContent)) {
      for (const part of msgContent as Array<Record<string, unknown>>) {
        if (part && typeof part === "object" && typeof part["text"] === "string") {
          contentBlocks.push({ type: "text", text: part["text"] });
        }
      }
    }

    const toolCalls = Array.isArray(message["tool_calls"])
      ? (message["tool_calls"] as Array<Record<string, unknown>>)
      : [];
    for (const tc of toolCalls) {
      const fn = tc["function"] as Record<string, unknown> | undefined;
      contentBlocks.push({
        type: "tool_use",
        id: String(tc["id"] ?? `toolu_${crypto.randomBytes(6).toString("hex")}`),
        name: String(fn?.["name"] ?? ""),
        input: safeParseJsonObject(fn?.["arguments"]),
      });
    }

    const anthropicResponse = {
      id: typeof json["id"] === "string" ? json["id"] : `msg_${crypto.randomBytes(8).toString("hex")}`,
      type: "message",
      role: "assistant",
      model: lockedModelId,
      content: contentBlocks,
      stop_reason: mapOpenAiFinishReasonToAnthropic(finishReason),
      stop_sequence: null,
      usage: {
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
      },
    };

    return {
      body: Buffer.from(JSON.stringify(anthropicResponse), "utf8"),
      usage,
    };
  }

  createStreamTranslator(lockedModelId: string): StreamTranslationState {
    const messageId = `msg_${crypto.randomBytes(8).toString("hex")}`;
    let lineBuffer = "";
    let started = false;
    let finalized = false;
    let nextBlockIndex = 0;
    let openTextBlockIndex: number | null = null;
    const openToolBlocks = new Map<number, { blockIndex: number; id: string; name: string }>();
    let stopReason = "end_turn";
    const usage: ParsedTokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

    const ensureStarted = (out: string[]) => {
      if (started) return;
      started = true;
      out.push(
        formatAnthropicSseEvent("message_start", {
          type: "message_start",
          message: {
            id: messageId,
            type: "message",
            role: "assistant",
            model: lockedModelId,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: usage.inputTokens, output_tokens: 0 },
          },
        })
      );
    };

    const closeOpenTextBlock = (out: string[]) => {
      if (openTextBlockIndex !== null) {
        out.push(
          formatAnthropicSseEvent("content_block_stop", {
            type: "content_block_stop",
            index: openTextBlockIndex,
          })
        );
        openTextBlockIndex = null;
      }
    };

    const emitFinalize = (): string[] => {
      if (finalized) return [];
      finalized = true;
      const out: string[] = [];
      ensureStarted(out);
      closeOpenTextBlock(out);
      for (const tb of openToolBlocks.values()) {
        out.push(
          formatAnthropicSseEvent("content_block_stop", {
            type: "content_block_stop",
            index: tb.blockIndex,
          })
        );
      }
      openToolBlocks.clear();
      out.push(
        formatAnthropicSseEvent("message_delta", {
          type: "message_delta",
          delta: { stop_reason: stopReason, stop_sequence: null },
          usage: { output_tokens: usage.outputTokens },
        })
      );
      out.push(formatAnthropicSseEvent("message_stop", { type: "message_stop" }));
      return out;
    };

    const handleLine = (rawLine: string, out: string[]) => {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      if (payload === "[DONE]") {
        out.push(...emitFinalize());
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(payload) as Record<string, unknown>;
      } catch {
        return;
      }

      const chunkUsage = extractUsageFromJsonObject(parsed);
      if (chunkUsage.inputTokens > 0) usage.inputTokens = Math.max(usage.inputTokens, chunkUsage.inputTokens);
      if (chunkUsage.outputTokens > 0) usage.outputTokens = Math.max(usage.outputTokens, chunkUsage.outputTokens);
      if (chunkUsage.totalTokens > 0) usage.totalTokens = Math.max(usage.totalTokens, chunkUsage.totalTokens);

      ensureStarted(out);

      const choices = Array.isArray(parsed["choices"])
        ? (parsed["choices"] as Array<Record<string, unknown>>)
        : [];
      const choice = choices[0];
      if (!choice) return;

      const delta = choice["delta"] as Record<string, unknown> | undefined;
      if (delta && typeof delta === "object") {
        if (typeof delta["content"] === "string" && delta["content"].length > 0) {
          if (openTextBlockIndex === null) {
            openTextBlockIndex = nextBlockIndex++;
            out.push(
              formatAnthropicSseEvent("content_block_start", {
                type: "content_block_start",
                index: openTextBlockIndex,
                content_block: { type: "text", text: "" },
              })
            );
          }
          out.push(
            formatAnthropicSseEvent("content_block_delta", {
              type: "content_block_delta",
              index: openTextBlockIndex,
              delta: { type: "text_delta", text: delta["content"] },
            })
          );
        }

        if (Array.isArray(delta["tool_calls"])) {
          closeOpenTextBlock(out);
          for (const tc of delta["tool_calls"] as Array<Record<string, unknown>>) {
            const tcIdx = typeof tc["index"] === "number" ? tc["index"] : 0;
            const fn = tc["function"] as Record<string, unknown> | undefined;
            let state = openToolBlocks.get(tcIdx);
            if (!state) {
              state = {
                blockIndex: nextBlockIndex++,
                id: String(tc["id"] ?? `toolu_${crypto.randomBytes(6).toString("hex")}`),
                name: String(fn?.["name"] ?? ""),
              };
              openToolBlocks.set(tcIdx, state);
              out.push(
                formatAnthropicSseEvent("content_block_start", {
                  type: "content_block_start",
                  index: state.blockIndex,
                  content_block: {
                    type: "tool_use",
                    id: state.id,
                    name: state.name,
                    input: {},
                  },
                })
              );
            }
            if (typeof fn?.["arguments"] === "string" && fn["arguments"].length > 0) {
              out.push(
                formatAnthropicSseEvent("content_block_delta", {
                  type: "content_block_delta",
                  index: state.blockIndex,
                  delta: { type: "input_json_delta", partial_json: fn["arguments"] },
                })
              );
            }
          }
        }
      }

      if (choice["finish_reason"] !== undefined && choice["finish_reason"] !== null) {
        stopReason = mapOpenAiFinishReasonToAnthropic(choice["finish_reason"]);
      }
    };

    return {
      processChunk(chunkText: string): string[] {
        lineBuffer += chunkText;
        const lines = lineBuffer.split("\n");
        lineBuffer = lines.pop() ?? "";
        const out: string[] = [];
        for (const line of lines) {
          handleLine(line, out);
        }
        return out;
      },
      finalize() {
        const out: string[] = [];
        if (lineBuffer.trim().length > 0) {
          handleLine(lineBuffer, out);
          lineBuffer = "";
        }
        out.push(...emitFinalize());
        if (usage.inputTokens + usage.outputTokens > usage.totalTokens) {
          usage.totalTokens = usage.inputTokens + usage.outputTokens;
        }
        return { chunks: out, usage };
      },
    };
  }
}

export class OpenAiToAnthropicTranslator implements ProtocolTranslator {
  readonly from: WireProtocol = "openai";
  readonly to: WireProtocol = "anthropic";

  translateRequest(
    rawBody: Buffer,
    upstreamSuffix: string,
    lockedModelId: string
  ): TranslatedRequest {
    const { query } = splitPathAndQuery(upstreamSuffix);
    const parsed = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;

    const systemParts: string[] = [];
    const anthropicMessages: Array<{ role: "user" | "assistant"; content: Array<Record<string, unknown>> }> = [];

    const pushAnthropicBlocks = (
      role: "user" | "assistant",
      blocks: Array<Record<string, unknown>>
    ) => {
      if (blocks.length === 0) return;
      const last = anthropicMessages[anthropicMessages.length - 1];
      if (last && last.role === role) {
        last.content.push(...blocks);
      } else {
        anthropicMessages.push({ role, content: [...blocks] });
      }
    };

    const messages = Array.isArray(parsed["messages"])
      ? (parsed["messages"] as Array<Record<string, unknown>>)
      : [];

    for (const msg of messages) {
      const role = String(msg["role"] ?? "user");
      const content = msg["content"];

      if (role === "system" || role === "developer") {
        if (typeof content === "string" && content.length > 0) {
          systemParts.push(content);
        } else if (Array.isArray(content)) {
          const text = content
            .filter((p) => p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string")
            .map((p) => String((p as { text: string }).text))
            .join("\n");
          if (text) systemParts.push(text);
        }
        continue;
      }

      if (role === "tool") {
        pushAnthropicBlocks("user", [
          {
            type: "tool_result",
            tool_use_id: String(msg["tool_call_id"] ?? ""),
            content: typeof content === "string" ? content : JSON.stringify(content ?? ""),
          },
        ]);
        continue;
      }

      if (role === "assistant") {
        const blocks: Array<Record<string, unknown>> = [];
        if (typeof content === "string" && content.length > 0) {
          blocks.push({ type: "text", text: content });
        }
        if (Array.isArray(msg["tool_calls"])) {
          for (const tc of msg["tool_calls"] as Array<Record<string, unknown>>) {
            const fn = tc["function"] as Record<string, unknown> | undefined;
            blocks.push({
              type: "tool_use",
              id: String(tc["id"] ?? `toolu_${crypto.randomBytes(6).toString("hex")}`),
              name: String(fn?.["name"] ?? ""),
              input: safeParseJsonObject(fn?.["arguments"]),
            });
          }
        }
        pushAnthropicBlocks("assistant", blocks.length > 0 ? blocks : [{ type: "text", text: "" }]);
        continue;
      }

      // user role
      const blocks: Array<Record<string, unknown>> = [];
      if (typeof content === "string") {
        blocks.push({ type: "text", text: content });
      } else if (Array.isArray(content)) {
        for (const part of content as Array<Record<string, unknown>>) {
          if (!part || typeof part !== "object") continue;
          if (part["type"] === "text" && typeof part["text"] === "string") {
            blocks.push({ type: "text", text: part["text"] });
          } else if (part["type"] === "image_url") {
            const imgObj = part["image_url"] as Record<string, unknown> | undefined;
            const url = typeof imgObj?.["url"] === "string" ? imgObj["url"] : "";
            const dataMatch = /^data:([^;]+);base64,(.+)$/.exec(url);
            if (dataMatch) {
              blocks.push({
                type: "image",
                source: {
                  type: "base64",
                  media_type: dataMatch[1],
                  data: dataMatch[2],
                },
              });
            } else if (url) {
              blocks.push({
                type: "image",
                source: { type: "url", url },
              });
            }
          }
        }
      }
      pushAnthropicBlocks("user", blocks.length > 0 ? blocks : [{ type: "text", text: "" }]);
    }

    const stream = Boolean(parsed["stream"]);
    const maxTokens =
      typeof parsed["max_completion_tokens"] === "number"
        ? parsed["max_completion_tokens"]
        : typeof parsed["max_tokens"] === "number"
          ? parsed["max_tokens"]
          : 4096;

    const anthropicBody: Record<string, unknown> = {
      model: lockedModelId,
      max_tokens: maxTokens,
      messages: anthropicMessages,
      stream,
    };

    if (systemParts.length > 0) {
      anthropicBody["system"] = systemParts.join("\n\n");
    }
    if (typeof parsed["temperature"] === "number") {
      anthropicBody["temperature"] = parsed["temperature"];
    }
    if (typeof parsed["top_p"] === "number") {
      anthropicBody["top_p"] = parsed["top_p"];
    }
    if (typeof parsed["stop"] === "string") {
      anthropicBody["stop_sequences"] = [parsed["stop"]];
    } else if (Array.isArray(parsed["stop"])) {
      anthropicBody["stop_sequences"] = parsed["stop"];
    }

    if (Array.isArray(parsed["tools"]) && parsed["tools"].length > 0) {
      anthropicBody["tools"] = (parsed["tools"] as Array<Record<string, unknown>>)
        .filter((t) => t && typeof t === "object")
        .map((t) => {
          const fn = (t["function"] as Record<string, unknown> | undefined) ?? t;
          return {
            name: String(fn["name"] ?? ""),
            ...(typeof fn["description"] === "string" ? { description: fn["description"] } : {}),
            input_schema: fn["parameters"] ?? { type: "object", properties: {} },
          };
        });
    }

    const toolChoice = parsed["tool_choice"];
    if (toolChoice === "auto") {
      anthropicBody["tool_choice"] = { type: "auto" };
    } else if (toolChoice === "required") {
      anthropicBody["tool_choice"] = { type: "any" };
    } else if (toolChoice === "none") {
      anthropicBody["tool_choice"] = { type: "none" };
    } else if (toolChoice && typeof toolChoice === "object") {
      const fn = (toolChoice as Record<string, unknown>)["function"] as
        | Record<string, unknown>
        | undefined;
      if (typeof fn?.["name"] === "string") {
        anthropicBody["tool_choice"] = { type: "tool", name: fn["name"] };
      }
    }

    return {
      upstreamSuffix: `/v1/messages${query}`,
      body: Buffer.from(JSON.stringify(anthropicBody), "utf8"),
      stream,
    };
  }

  translateJsonResponse(
    rawBody: Buffer,
    lockedModelId: string
  ): { body: Buffer; usage: ParsedTokenUsage } {
    const json = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
    const usage = extractUsageFromJsonObject(json);

    const blocks = Array.isArray(json["content"])
      ? (json["content"] as Array<Record<string, unknown>>)
      : [];
    const textParts: string[] = [];
    const toolCalls: Array<Record<string, unknown>> = [];

    for (const block of blocks) {
      if (!block || typeof block !== "object") continue;
      if (block["type"] === "text" && typeof block["text"] === "string") {
        textParts.push(block["text"]);
      } else if (block["type"] === "tool_use") {
        toolCalls.push({
          id: String(block["id"] ?? `call_${crypto.randomBytes(6).toString("hex")}`),
          type: "function",
          function: {
            name: String(block["name"] ?? ""),
            arguments: JSON.stringify(block["input"] ?? {}),
          },
        });
      }
    }

    const message: Record<string, unknown> = {
      role: "assistant",
      content: textParts.length > 0 ? textParts.join("\n") : toolCalls.length > 0 ? null : "",
    };
    if (toolCalls.length > 0) {
      message["tool_calls"] = toolCalls;
    }

    const openAiResponse = {
      id: typeof json["id"] === "string" ? json["id"] : `chatcmpl_${crypto.randomBytes(8).toString("hex")}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: lockedModelId,
      choices: [
        {
          index: 0,
          message,
          finish_reason: mapAnthropicStopReasonToOpenAi(json["stop_reason"]),
        },
      ],
      usage: {
        prompt_tokens: usage.inputTokens,
        completion_tokens: usage.outputTokens,
        total_tokens: usage.totalTokens,
      },
    };

    return {
      body: Buffer.from(JSON.stringify(openAiResponse), "utf8"),
      usage,
    };
  }

  createStreamTranslator(lockedModelId: string): StreamTranslationState {
    const completionId = `chatcmpl_${crypto.randomBytes(8).toString("hex")}`;
    const created = Math.floor(Date.now() / 1000);
    let lineBuffer = "";
    let finalized = false;
    let sentRole = false;
    let finishReason: string | null = null;
    let nextToolIndex = 0;
    const blockIndexToToolIndex = new Map<number, number>();
    const usage: ParsedTokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

    const makeChunk = (
      delta: Record<string, unknown>,
      chunkFinishReason: string | null = null,
      extra?: Record<string, unknown>
    ) =>
      `data: ${JSON.stringify({
        id: completionId,
        object: "chat.completion.chunk",
        created,
        model: lockedModelId,
        choices: [{ index: 0, delta, finish_reason: chunkFinishReason }],
        ...extra,
      })}\n\n`;

    const ensureRole = (out: string[]) => {
      if (sentRole) return;
      sentRole = true;
      out.push(makeChunk({ role: "assistant" }));
    };

    const emitFinalize = (): string[] => {
      if (finalized) return [];
      finalized = true;
      const out: string[] = [];
      if (usage.inputTokens + usage.outputTokens > usage.totalTokens) {
        usage.totalTokens = usage.inputTokens + usage.outputTokens;
      }
      if (finishReason === null) {
        out.push(makeChunk({}, "stop"));
      }
      if (usage.totalTokens > 0) {
        out.push(
          `data: ${JSON.stringify({
            id: completionId,
            object: "chat.completion.chunk",
            created,
            model: lockedModelId,
            choices: [],
            usage: {
              prompt_tokens: usage.inputTokens,
              completion_tokens: usage.outputTokens,
              total_tokens: usage.totalTokens,
            },
          })}\n\n`
        );
      }
      out.push("data: [DONE]\n\n");
      return out;
    };

    const handleLine = (rawLine: string, out: string[]) => {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") return;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(payload) as Record<string, unknown>;
      } catch {
        return;
      }

      const evtUsage = extractUsageFromJsonObject(parsed);
      if (evtUsage.inputTokens > 0) usage.inputTokens = Math.max(usage.inputTokens, evtUsage.inputTokens);
      if (evtUsage.outputTokens > 0) usage.outputTokens = Math.max(usage.outputTokens, evtUsage.outputTokens);
      if (evtUsage.totalTokens > 0) usage.totalTokens = Math.max(usage.totalTokens, evtUsage.totalTokens);

      const type = parsed["type"];
      if (type === "message_start") {
        ensureRole(out);
      } else if (type === "content_block_start") {
        ensureRole(out);
        const block = parsed["content_block"] as Record<string, unknown> | undefined;
        const blockIndex = typeof parsed["index"] === "number" ? parsed["index"] : 0;
        if (block?.["type"] === "tool_use") {
          const toolIdx = nextToolIndex++;
          blockIndexToToolIndex.set(blockIndex, toolIdx);
          out.push(
            makeChunk({
              tool_calls: [
                {
                  index: toolIdx,
                  id: String(block["id"] ?? `call_${crypto.randomBytes(6).toString("hex")}`),
                  type: "function",
                  function: {
                    name: String(block["name"] ?? ""),
                    arguments: "",
                  },
                },
              ],
            })
          );
        }
      } else if (type === "content_block_delta") {
        ensureRole(out);
        const delta = parsed["delta"] as Record<string, unknown> | undefined;
        const blockIndex = typeof parsed["index"] === "number" ? parsed["index"] : 0;
        if (delta?.["type"] === "text_delta" && typeof delta["text"] === "string") {
          out.push(makeChunk({ content: delta["text"] }));
        } else if (
          delta?.["type"] === "input_json_delta" &&
          typeof delta["partial_json"] === "string"
        ) {
          const toolIdx = blockIndexToToolIndex.get(blockIndex) ?? 0;
          out.push(
            makeChunk({
              tool_calls: [
                {
                  index: toolIdx,
                  function: { arguments: delta["partial_json"] },
                },
              ],
            })
          );
        }
      } else if (type === "message_delta") {
        const delta = parsed["delta"] as Record<string, unknown> | undefined;
        if (delta?.["stop_reason"] !== undefined && delta["stop_reason"] !== null) {
          finishReason = mapAnthropicStopReasonToOpenAi(delta["stop_reason"]);
          out.push(makeChunk({}, finishReason));
        }
      } else if (type === "message_stop") {
        out.push(...emitFinalize());
      }
    };

    return {
      processChunk(chunkText: string): string[] {
        lineBuffer += chunkText;
        const lines = lineBuffer.split("\n");
        lineBuffer = lines.pop() ?? "";
        const out: string[] = [];
        for (const line of lines) {
          handleLine(line, out);
        }
        return out;
      },
      finalize() {
        const out: string[] = [];
        if (lineBuffer.trim().length > 0) {
          handleLine(lineBuffer, out);
          lineBuffer = "";
        }
        out.push(...emitFinalize());
        if (usage.inputTokens + usage.outputTokens > usage.totalTokens) {
          usage.totalTokens = usage.inputTokens + usage.outputTokens;
        }
        return { chunks: out, usage };
      },
    };
  }
}

export class ProtocolTranslatorRegistry {
  private readonly translators = new Map<string, ProtocolTranslator>();

  constructor(initial?: ProtocolTranslator[]) {
    const defaults = initial ?? [
      new AnthropicToOpenAiTranslator(),
      new OpenAiToAnthropicTranslator(),
    ];
    for (const t of defaults) {
      this.register(t);
    }
  }

  register(translator: ProtocolTranslator): void {
    this.translators.set(`${translator.from}->${translator.to}`, translator);
  }

  get(from: WireProtocol, to: WireProtocol): ProtocolTranslator | undefined {
    return this.translators.get(`${from}->${to}`);
  }
}
