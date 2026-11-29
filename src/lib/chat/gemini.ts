import "server-only";

import type { ChatTurn } from "@/lib/chat/assistant";
import { readSseText, type PickText } from "@/lib/chat/sse";

// Google Gemini (free tier, key from aistudio.google.com) over its REST API.
// Set GEMINI_MODEL to use another model.
const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
const geminiUrl = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
export const GEMINI_TIMEOUT_MS = 45_000;

export const geminiApiKey = () => process.env.GEMINI_API_KEY?.trim() || "";

export type GeminiResult =
  | { ok: true; body: ReadableStream<Uint8Array>; timeout: AbortSignal; pick?: PickText }
  | { ok: false; reason: "aborted" | "timeout" | "network" | "rejected" | "rate_limited" | "failed" };

/** Starts a streamed Gemini reply. Never throws; failures come back as a reason. */
export async function startGemini(options: {
  apiKey: string;
  systemPrompt: string;
  messages: ChatTurn[];
  signal: AbortSignal;
  maxOutputTokens?: number;
  logTag: string;
}): Promise<GeminiResult> {
  const timeout = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  const signal = AbortSignal.any([options.signal, timeout]);
  let upstream: Response;
  try {
    upstream = await fetch(geminiUrl(MODEL), {
      method: "POST",
      headers: { "x-goog-api-key": options.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: options.systemPrompt }] },
        contents: options.messages.map((turn) => ({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.content }] })),
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: options.maxOutputTokens ?? 1024,
          // 2.5 models "think" by default; skipping it keeps replies fast and inside the free quota.
          ...(/2\.5-flash/.test(MODEL) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (options.signal.aborted) return { ok: false, reason: "aborted" };
    console.error(`[${options.logTag}] could not reach Gemini`, timeout.aborted ? "timeout" : error);
    return { ok: false, reason: timeout.aborted ? "timeout" : "network" };
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    if (upstream.status === 429) {
      console.warn(`[${options.logTag}] Gemini quota or rate limit reached`);
      return { ok: false, reason: "rate_limited" };
    }
    if ((upstream.status === 400 && /API key/i.test(detail)) || upstream.status === 401 || upstream.status === 403) {
      console.error(`[${options.logTag}] GEMINI_API_KEY was rejected`);
      return { ok: false, reason: "rejected" };
    }
    console.error(`[${options.logTag}] Gemini request failed`, { status: upstream.status, detail: detail.slice(0, 300) });
    return { ok: false, reason: "failed" };
  }
  return { ok: true, body: upstream.body, timeout };
}

/**
 * Pipes Gemini's SSE reply to the browser as plain text. If Gemini sends no text
 * (e.g. a safety block) or fails before any text, `fallback()` is sent instead.
 */
export function geminiTextStream(result: Extract<GeminiResult, { ok: true }>, request: Request, fallback: () => string, logTag: string) {
  const encoder = new TextEncoder();
  const geminiBody = result.body;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let wroteText = false;
      try {
        for await (const text of readSseText(geminiBody, result.pick)) {
          wroteText = true;
          controller.enqueue(encoder.encode(text));
        }
        if (!wroteText) controller.enqueue(encoder.encode(fallback()));
      } catch (error) {
        if (!request.signal.aborted) {
          console.error(`[${logTag}] stream failed`, error);
          controller.enqueue(encoder.encode(!wroteText
            ? fallback()
            : result.timeout.aborted
              ? "\n\n_The assistant took too long to finish. Please try again._"
              : "\n\n_The assistant was interrupted. Please try again in a moment._"));
        }
      } finally {
        try { controller.close(); } catch { /* already closed by a cancel */ }
      }
    },
    cancel() { void geminiBody.cancel().catch(() => undefined); },
  });
}

/**
 * Simple per-user limit so one account can't run up the AI bill. In-memory:
 * resets on deploy and is per server instance, which is enough here.
 */
export function createRateLimiter(windowMs: number, maxRequests: number) {
  const usage = new Map<string, number[]>();
  return (userId: string) => {
    const now = Date.now();
    if (usage.size > 500) {
      for (const [id, times] of usage) if (!times.some((time) => now - time < windowMs)) usage.delete(id);
    }
    const recent = (usage.get(userId) ?? []).filter((time) => now - time < windowMs);
    if (recent.length >= maxRequests) {
      usage.set(userId, recent);
      return true;
    }
    recent.push(now);
    usage.set(userId, recent);
    return false;
  };
}

export function textResponse(body: BodyInit, mode: "ai" | "offline") {
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Assistant-Mode": mode,
    },
  });
}
