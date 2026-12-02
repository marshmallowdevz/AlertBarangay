import "server-only";

import type { ChatTurn } from "@/lib/chat/assistant";
import { GEMINI_TIMEOUT_MS, type GeminiResult } from "@/lib/chat/gemini";
import type { PickText } from "@/lib/chat/sse";

// Groq: free tier with no credit card (console.groq.com), OpenAI-compatible API.
// Free-tier limits are per minute and per day; set GROQ_MODEL to pick another model
// from https://console.groq.com/docs/models.
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";

export const groqApiKey = () => process.env.GROQ_API_KEY?.trim() || "";

/** OpenAI-style stream chunks carry text in choices[0].delta.content. */
export const openAiText: PickText = (event) =>
  (event as { choices?: { delta?: { content?: string | null } }[] })?.choices?.[0]?.delta?.content || null;

/** Starts a streamed Groq reply. Never throws; failures come back as a reason. */
export async function startGroq(options: {
  apiKey: string;
  systemPrompt: string;
  messages: ChatTurn[];
  signal: AbortSignal;
  maxOutputTokens?: number;
  logTag: string;
}): Promise<GeminiResult> {
  const timeout = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  const signal = AbortSignal.any([options.signal, timeout]);
  const reasoningModel = /gpt-oss/.test(MODEL);
  let upstream: Response;
  try {
    upstream = await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        stream: true,
        temperature: 0.4,
        max_completion_tokens: options.maxOutputTokens ?? 1024,
        // Reasoning models: keep thinking short (faster, fewer free-tier tokens) and out of the reply.
        ...(reasoningModel ? { reasoning_effort: "low", include_reasoning: false } : {}),
        messages: [{ role: "system", content: options.systemPrompt }, ...options.messages],
      }),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (options.signal.aborted) return { ok: false, reason: "aborted" };
    console.error(`[${options.logTag}] could not reach Groq`, timeout.aborted ? "timeout" : error);
    return { ok: false, reason: timeout.aborted ? "timeout" : "network" };
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    if (upstream.status === 429) {
      console.warn(`[${options.logTag}] Groq free-tier rate limit reached`);
      return { ok: false, reason: "rate_limited" };
    }
    if (upstream.status === 401 || upstream.status === 403) {
      console.error(`[${options.logTag}] GROQ_API_KEY was rejected`);
      return { ok: false, reason: "rejected" };
    }
    console.error(`[${options.logTag}] Groq request failed`, { status: upstream.status, detail: detail.slice(0, 300) });
    return { ok: false, reason: "failed" };
  }
  return { ok: true, body: upstream.body, timeout, pick: openAiText };
}
