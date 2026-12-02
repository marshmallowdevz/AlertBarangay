"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Check, Copy, FilePlus2, RotateCcw, SquarePen, Square, X } from "lucide-react";
import { CHAT_MAX_MESSAGE_CHARS, CHAT_MAX_MESSAGES } from "@/lib/chat/assistant";
import { parseAnnouncementDraft, type AnnouncementDraft } from "@/lib/chat/announcement-draft";
import { Markdown } from "./markdown";
import "./assistant.css";

export type AssistantAudience = "resident" | "staff";
export type AssistantLanguage = "en" | "fil" | "ceb";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status?: "streaming" | "done" | "stopped" | "error";
  offline?: boolean;
};

type Chip = { label: string; prompt: string; mode: "send" | "fill" };

const CHIPS: Record<AssistantAudience, Record<"en" | "fil", Chip[]>> = {
  resident: {
    en: [
      { label: "Check my report status", prompt: "What's the status of my reports?", mode: "send" },
      { label: "Help me write a report", prompt: "Help me write a clear report about: ", mode: "fill" },
      { label: "Latest barangay announcements", prompt: "Summarize the latest barangay announcements.", mode: "send" },
      { label: "Requirements for Barangay Clearance", prompt: "What are the requirements for a Barangay Clearance?", mode: "send" },
      { label: "Emergency hotlines", prompt: "What are the emergency hotlines?", mode: "send" },
    ],
    fil: [
      { label: "Status ng aking ulat", prompt: "Ano na ang status ng aking mga ulat?", mode: "send" },
      { label: "Tulungan akong magsulat ng ulat", prompt: "Tulungan mo akong sumulat ng malinaw na ulat tungkol sa: ", mode: "fill" },
      { label: "Pinakabagong anunsyo", prompt: "Ibuod ang pinakabagong mga anunsyo ng barangay.", mode: "send" },
      { label: "Requirements sa Barangay Clearance", prompt: "Ano ang mga kailangan para sa Barangay Clearance?", mode: "send" },
      { label: "Mga hotline", prompt: "Ano ang mga emergency hotline?", mode: "send" },
    ],
  },
  staff: {
    en: [
      { label: "Summarize pending reports", prompt: "Summarize the pending and in-progress reports and tell me what to prioritize.", mode: "send" },
      { label: "Draft an announcement", prompt: "Draft an announcement from these notes:\n- ", mode: "fill" },
      { label: "What are the top issues this week?", prompt: "What are the top issues this week compared with last week?", mode: "send" },
      { label: "Help me reply to a resident report", prompt: "Help me reply to the resident about report ", mode: "fill" },
    ],
    fil: [],
  },
};

const MAX_STORED = 40;
const storageKey = (audience: AssistantAudience, userId: string) => `alertbarangay-ai:v1:${audience}:${userId}`;
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

function loadHistory(key: string | null): Message[] {
  if (!key) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as Message[];
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && (item.role === "user" || item.role === "assistant") && typeof item.content === "string")
        .map((item) => ({ ...item, status: item.status === "streaming" ? "stopped" : item.status }))
      : [];
  } catch { return []; }
}

function friendlyError(status: number, serverMessage: string) {
  if (status === 401) return "Your session has expired. Please sign in again to keep chatting.";
  if (status === 429) return serverMessage || "You've sent a lot of messages. Please wait a few minutes and try again.";
  if (status >= 500) return serverMessage || "The assistant is having trouble right now. Please try again in a moment.";
  return serverMessage || "Something went wrong. Please try again.";
}

/** Gradient-ring assistant avatar. */
export function AiOrb({ size = 32, active = false }: { size?: number; active?: boolean }) {
  return <span className={`aiw-orb ${active ? "active" : ""}`} style={{ width: size, height: size }} aria-hidden="true"><span className="aiw-orb-core" /></span>;
}

export type AssistantPanelProps = {
  open: boolean;
  onClose: () => void;
  audience: AssistantAudience;
  userId: string | null | undefined;
  displayName?: string;
  language?: AssistantLanguage;
  /** "sheet": bottom sheet on phones / floating card on desktop. "drawer": right-hand slide-over. */
  variant?: "sheet" | "drawer";
  /** Staff only: shows "Use in New announcement" under drafted announcements. */
  onUseAnnouncement?: (draft: AnnouncementDraft) => void;
};

export function AssistantPanel({ open, onClose, audience, userId, displayName = "", language = "en", variant = "sheet", onUseAnnouncement }: AssistantPanelProps) {
  const key = userId ? storageKey(audience, userId) : null;
  const [messages, setMessages] = useState<Message[]>(() => (typeof window === "undefined" ? [] : loadHistory(key)));
  const [loadedKey, setLoadedKey] = useState(key);
  const [input, setInput] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const streaming = messages.some((message) => message.status === "streaming");
  const chips = CHIPS[audience][language === "fil" && CHIPS[audience].fil.length ? "fil" : "en"];
  const firstName = displayName.trim().split(/\s+/)[0] ?? "";

  // A different signed-in user gets their own history.
  if (loadedKey !== key) {
    setLoadedKey(key);
    setMessages(loadHistory(key));
  }

  // Persist finished conversations per user.
  useEffect(() => {
    if (!key || streaming) return;
    try {
      if (messages.length) localStorage.setItem(key, JSON.stringify(messages.slice(-MAX_STORED)));
      else localStorage.removeItem(key);
    } catch { /* storage full or blocked: history just isn't kept */ }
  }, [key, messages, streaming]);

  // Keep the newest text in view while it streams.
  useEffect(() => {
    const list = listRef.current;
    if (list && open) list.scrollTop = list.scrollHeight;
  }, [messages, open]);

  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("keydown", onKey); };
  }, [open, onClose]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const autosize = () => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 140)}px`;
  };

  const send = useCallback(async (text: string, history: Message[]) => {
    const content = text.trim().slice(0, CHAT_MAX_MESSAGE_CHARS);
    if (!content) return;
    const user: Message = { id: newId(), role: "user", content, status: "done" };
    const reply: Message = { id: newId(), role: "assistant", content: "", status: "streaming" };
    const turns = [...history.filter((message) => message.status !== "error" && message.content.trim()), user]
      .slice(-CHAT_MAX_MESSAGES)
      .map(({ role, content: body }) => ({ role, content: body }));
    setMessages([...history, user, reply]);
    setInput("");
    requestAnimationFrame(autosize);

    const update = (patch: Partial<Message> | ((message: Message) => Partial<Message>)) =>
      setMessages((current) => current.map((message) => (message.id === reply.id ? { ...message, ...(typeof patch === "function" ? patch(message) : patch) } : message)));

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: turns, lang: language }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        update({ content: friendlyError(response.status, payload?.error ?? ""), status: "error" });
        return;
      }
      const offline = response.headers.get("X-Assistant-Mode") === "offline";
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (chunk) update((message) => ({ content: message.content + chunk }));
      }
      update((message) => ({ status: "done", offline, content: message.content.trim() || "Sorry, I couldn't come up with an answer. Please try rephrasing." }));
    } catch (error) {
      if (controller.signal.aborted) {
        update((message) => ({ status: "stopped", content: message.content }));
        return;
      }
      const offlineNow = typeof navigator !== "undefined" && navigator.onLine === false;
      update({
        status: "error",
        content: offlineNow ? "You appear to be offline. Check your connection and try again." : "We couldn't reach the assistant. Check your connection and try again.",
      });
      console.error("[assistant] request failed", error);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [language]);

  const submit = () => { if (!streaming) void send(input, messages); };
  const stop = () => abortRef.current?.abort();
  const reset = () => { stop(); setMessages([]); setInput(""); inputRef.current?.focus(); };
  const retry = () => {
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    if (!lastUser || streaming) return;
    const index = messages.lastIndexOf(lastUser);
    void send(lastUser.content, messages.slice(0, index));
  };
  const pickChip = (chip: Chip) => {
    if (streaming) return;
    if (chip.mode === "send") { void send(chip.prompt, messages); return; }
    setInput(chip.prompt);
    requestAnimationFrame(() => {
      const field = inputRef.current;
      if (!field) return;
      field.focus();
      field.setSelectionRange(chip.prompt.length, chip.prompt.length);
      autosize();
    });
  };
  const copy = async (message: Message) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(message.id);
      window.setTimeout(() => setCopied((current) => (current === message.id ? null : current)), 1500);
    } catch { /* clipboard blocked */ }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const subtitle = audience === "staff" ? "Assistant for barangay officials" : language === "fil" ? "Ang iyong Barangay Assistant" : "Your Barangay Assistant";
  const greeting = language === "fil"
    ? `Kumusta${firstName ? `, ${firstName}` : ""}! Paano kita matutulungan?`
    : `Hi${firstName ? ` ${firstName}` : ""}! How can I help?`;
  const intro = audience === "staff"
    ? "I can summarize reports, spot trends, and draft announcements or replies to residents, using live AlertBarangay data."
    : language === "fil"
      ? "Matutulungan kitang sumulat ng ulat, tingnan ang status ng iyong mga ulat, at ipaliwanag ang mga anunsyo. Maaari kang magtanong sa English, Tagalog o Bisaya."
      : "I can help you write a report, check your reports' status, and explain barangay announcements. Ask in English, Tagalog or Bisaya.";
  const disclaimer = "AI assistant can make mistakes. For life-threatening emergencies, call local emergency services (911) immediately.";

  return <div className={`aiw-root aiw-${variant} ${open ? "open" : ""}`} aria-hidden={!open} inert={!open}>
    <button type="button" className="aiw-backdrop" aria-label="Close assistant" tabIndex={-1} onClick={onClose} />
    <section className="aiw-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="aiw-head">
        <AiOrb size={36} active={streaming} />
        <div className="aiw-head-text">
          <h2 id={titleId}>AlertBarangay AI</h2>
          <p>{subtitle}</p>
        </div>
        <button type="button" className="aiw-icon-btn" onClick={reset} disabled={!messages.length} title="New chat" aria-label="New chat"><SquarePen size={18} /></button>
        <button type="button" className="aiw-icon-btn" onClick={onClose} title="Close" aria-label="Close assistant"><X size={19} /></button>
      </header>

      <div className="aiw-body" ref={listRef} aria-live="polite" aria-busy={streaming}>
        {!messages.length ? <div className="aiw-welcome">
          <AiOrb size={64} />
          <h3>{greeting}</h3>
          <p>{intro}</p>
        </div> : messages.map((message) => message.role === "user"
          ? <div key={message.id} className="aiw-row user"><div className="aiw-bubble user">{message.content}</div></div>
          : <div key={message.id} className="aiw-row assistant">
            <AiOrb size={26} active={message.status === "streaming"} />
            <div className="aiw-assistant">
              <div className={`aiw-bubble assistant ${message.status === "error" ? "error" : ""}`}>
                {message.status === "streaming" && !message.content
                  ? <span className="aiw-typing" aria-label="Assistant is typing"><i /><i /><i /></span>
                  : <div className="aiw-md"><Markdown text={message.content} />{message.status === "streaming" && <span className="aiw-caret" aria-hidden="true" />}</div>}
              </div>
              {message.status !== "streaming" && <div className="aiw-meta">
                {message.status === "stopped" && <span className="aiw-note">Stopped</span>}
                {message.offline && <span className="aiw-note">Built-in answer</span>}
                {message.status === "error"
                  ? <button type="button" className="aiw-meta-btn" onClick={retry}><RotateCcw size={13} /> Try again</button>
                  : message.content && <button type="button" className="aiw-meta-btn" onClick={() => void copy(message)}>{copied === message.id ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}</button>}
                {audience === "staff" && onUseAnnouncement && message.status === "done" && (() => {
                  const draft = parseAnnouncementDraft(message.content);
                  return draft && <button type="button" className="aiw-meta-btn accent" onClick={() => onUseAnnouncement(draft)}><FilePlus2 size={13} /> Use in New announcement</button>;
                })()}
              </div>}
            </div>
          </div>)}
      </div>

      <footer className="aiw-foot">
        <div className="aiw-chips" role="list" aria-label="Suggested prompts">
          {chips.map((chip) => <button key={chip.label} type="button" role="listitem" className="aiw-chip" onClick={() => pickChip(chip)} disabled={streaming}>{chip.label}</button>)}
        </div>
        <form className="aiw-input" onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            maxLength={CHAT_MAX_MESSAGE_CHARS}
            onChange={(event) => { setInput(event.target.value); autosize(); }}
            onKeyDown={onKeyDown}
            placeholder={language === "fil" ? "Magtanong sa AlertBarangay AI…" : "Ask AlertBarangay AI…"}
            aria-label="Message AlertBarangay AI"
          />
          {streaming
            ? <button type="button" className="aiw-send stop" onClick={stop} aria-label="Stop generating" title="Stop generating"><Square size={14} fill="currentColor" /></button>
            : <button type="submit" className="aiw-send" disabled={!input.trim()} aria-label="Send message" title="Send"><ArrowUp size={18} /></button>}
        </form>
        <p className="aiw-disclaimer">{disclaimer}</p>
      </footer>
    </section>
  </div>;
}

/**
 * Floating gradient-ring launcher plus its chat sheet (resident app).
 * The panel mounts on first open and then stays mounted, so a reply keeps
 * streaming if the sheet is closed.
 */
export function AssistantLauncher({ hidden = false, label = "Open AlertBarangay AI", ...panel }: Omit<AssistantPanelProps, "open" | "onClose"> & { hidden?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button
      type="button"
      className={`aiw-fab ${hidden || open ? "is-hidden" : ""}`}
      onClick={() => { setMounted(true); setOpen(true); }}
      aria-label={label}
      title="AlertBarangay AI"
    >
      <AiOrb size={52} />
    </button>
    {mounted && <AssistantPanel {...panel} open={open && !hidden} onClose={close} variant="sheet" />}
  </>;
}

/** Header button that opens the assistant as a right-hand drawer (official portal). */
export function AssistantDrawerButton({ className = "ai-trigger", ...panel }: Omit<AssistantPanelProps, "open" | "onClose" | "variant"> & { className?: string }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" className={className} aria-haspopup="dialog" aria-expanded={open} onClick={() => { setMounted(true); setOpen(true); }}>
      <AiOrb size={20} /><span>AI Assistant</span>
    </button>
    {mounted && <AssistantPanel {...panel} open={open} onClose={close} variant="drawer" />}
  </>;
}
