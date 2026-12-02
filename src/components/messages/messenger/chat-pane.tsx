"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { ArrowLeft, ImagePlus, Link2, LoaderCircle, SendHorizontal, X } from "lucide-react";
import {
  ATTACHMENT_BUCKET, ATTACHMENT_TYPES, clockTime, dayLabel, describeError, dmClient, INCIDENT_COLUMNS, MAX_ATTACHMENT_BYTES, MESSAGE_COLUMNS,
  type Conversation, type DirectMessage, type DmRole, type IncidentSummary,
} from "./dm";
import { Avatar, IncidentCard, RoleBadge } from "./parts";
import { IncidentPicker } from "./incident-picker";

const PAGE_SIZE = 200;
const GROUP_GAP_MS = 5 * 60_000;
const TIME_GAP_MS = 30 * 60_000;
const TYPING_IDLE_MS = 3000;

function upsert(list: DirectMessage[], incoming: DirectMessage[]) {
  const byId = new Map(list.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, { ...byId.get(message.id), ...message });
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function ChatPane({ conversation, viewerId, viewerRole, peerOnline, attachIncidentId, onBack, onOpenIncident, onActivity }: {
  conversation: Conversation;
  viewerId: string;
  viewerRole: DmRole;
  peerOnline: boolean;
  /** Incident to pre-attach when the pane opens (from a report's Message button). */
  attachIncidentId?: string | null;
  onBack: () => void;
  onOpenIncident?: (incidentId: string) => void;
  onActivity: () => void;
}) {
  const supabase = dmClient();
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [incidentId, setIncidentId] = useState<string | null>(attachIncidentId ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [peerTyping, setPeerTyping] = useState(false);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [incidents, setIncidents] = useState<Record<string, IncidentSummary>>({});

  const feedRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingChannelRef = useRef<RealtimeChannel | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const typingRef = useRef(false);
  const stickToBottomRef = useRef(true);

  // Messages: newest page on open, then live inserts and read-receipt updates.
  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error } = await supabase.from("direct_messages").select(MESSAGE_COLUMNS)
        .eq("conversation_id", conversation.id).order("created_at", { ascending: false }).limit(PAGE_SIZE);
      if (!active) return;
      if (error) { setLoadError(describeError(error, "Messages couldn't be loaded.")); setStatus("error"); return; }
      setMessages(upsert([], (data ?? []) as DirectMessage[]));
      setStatus("ready");
    })();
    const channel = supabase.channel(`dm-thread-${conversation.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conversation.id}` },
        (payload) => setMessages((current) => upsert(current, [payload.new as DirectMessage])))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conversation.id}` },
        (payload) => setMessages((current) => upsert(current, [payload.new as DirectMessage])))
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [supabase, conversation.id]);

  // Typing indicator: a presence channel per conversation carrying only { typing }.
  useEffect(() => {
    const channel = supabase.channel(`dm-typing-${conversation.id}`, { config: { presence: { key: viewerId } } });
    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState() as Record<string, { typing?: boolean }[]>;
        setPeerTyping(Boolean(state[conversation.other_id]?.some((entry) => entry.typing)));
      })
      .subscribe((subscribeStatus) => {
        if (subscribeStatus === "SUBSCRIBED") void channel.track({ typing: false });
      });
    typingChannelRef.current = channel;
    return () => {
      clearTimeout(typingTimerRef.current);
      typingChannelRef.current = null;
      typingRef.current = false;
      void supabase.removeChannel(channel);
    };
  }, [supabase, conversation.id, conversation.other_id, viewerId]);

  const trackTyping = useCallback((typing: boolean) => {
    if (typingRef.current === typing) return;
    typingRef.current = typing;
    void typingChannelRef.current?.track({ typing });
  }, []);
  // Typing stops being announced after a few idle seconds.
  const setTyping = useCallback((typing: boolean) => {
    clearTimeout(typingTimerRef.current);
    if (typing) typingTimerRef.current = setTimeout(() => trackTyping(false), TYPING_IDLE_MS);
    trackTyping(typing);
  }, [trackTyping]);

  // Opening the conversation (or a new message arriving while it's open and visible) marks incoming messages read.
  const unreadIncoming = useMemo(() => messages.filter((message) => !message.is_read && message.sender_id !== viewerId).map((message) => message.id), [messages, viewerId]);
  useEffect(() => {
    if (!unreadIncoming.length) return undefined;
    let cancelled = false;
    const markRead = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      const { data, error } = await supabase.from("direct_messages").update({ is_read: true, read_at: new Date().toISOString() })
        .in("id", unreadIncoming).select(MESSAGE_COLUMNS);
      if (!error && data) { setMessages((current) => upsert(current, data as DirectMessage[])); onActivity(); }
    };
    void markRead();
    document.addEventListener("visibilitychange", markRead);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", markRead); };
  }, [supabase, unreadIncoming, onActivity]);

  // Signed URLs for image attachments (private bucket), fetched in one batch.
  useEffect(() => {
    const missing = messages.map((message) => message.attachment_url).filter((path): path is string => Boolean(path) && !imageUrls[path!]);
    if (!missing.length) return undefined;
    let active = true;
    (async () => {
      const { data } = await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrls(missing, 3600);
      if (!active || !data) return;
      const signed = data.flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : []));
      setImageUrls((current) => ({ ...current, ...Object.fromEntries(signed) }));
    })();
    return () => { active = false; };
  }, [supabase, messages, imageUrls]);

  // Incident summaries for cards in the feed and the composer chip.
  useEffect(() => {
    const ids = [...new Set([...messages.map((message) => message.incident_id), incidentId])].filter((id): id is string => Boolean(id) && !incidents[id!]);
    if (!ids.length) return undefined;
    let active = true;
    (async () => {
      const { data } = await supabase.from("incidents").select(INCIDENT_COLUMNS).in("id", ids);
      if (!active || !data) return;
      setIncidents((current) => ({ ...current, ...Object.fromEntries((data as IncidentSummary[]).map((item) => [item.id, item])) }));
    })();
    return () => { active = false; };
  }, [supabase, messages, incidentId, incidents]);

  // The preview chip's object URL is created with the file and released when it goes away.
  const previewRef = useRef("");
  const setAttachment = useCallback((next: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = next ? URL.createObjectURL(next) : "";
    setFile(next);
    setPreview(previewRef.current);
  }, []);
  useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current); }, []);

  // Auto-scroll: stay pinned to the newest message unless the reader scrolled up.
  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (feed && stickToBottomRef.current) feed.scrollTop = feed.scrollHeight;
  }, [messages, peerTyping, status]);
  const onFeedScroll = () => {
    const feed = feedRef.current;
    if (feed) stickToBottomRef.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
  };

  const autosize = () => {
    const area = textareaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight, 140)}px`;
  };

  function chooseFile(selected: File | undefined) {
    setSendError("");
    if (!selected) return;
    if (!ATTACHMENT_TYPES.includes(selected.type)) { setSendError("Choose a JPEG, PNG, WebP or GIF image."); return; }
    if (selected.size > MAX_ATTACHMENT_BYTES) { setSendError("Images must be 5 MB or smaller."); return; }
    setAttachment(selected);
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const content = text.trim();
    if (sending || (!content && !file && !incidentId)) return;
    setSending(true);
    setSendError("");
    setTyping(false);
    try {
      let attachmentPath: string | null = null;
      if (file) {
        const extension = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "img";
        attachmentPath = `${conversation.id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from(ATTACHMENT_BUCKET).upload(attachmentPath, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
      }
      const { data, error } = await supabase.from("direct_messages")
        .insert({ conversation_id: conversation.id, content, attachment_url: attachmentPath, incident_id: incidentId })
        .select(MESSAGE_COLUMNS).single();
      if (error) throw error;
      stickToBottomRef.current = true;
      setMessages((current) => upsert(current, [data as DirectMessage]));
      setText("");
      setAttachment(null);
      setIncidentId(null);
      requestAnimationFrame(() => { autosize(); textareaRef.current?.focus(); });
      onActivity();
    } catch (error) {
      setSendError(describeError(error, "Your message couldn't be sent. Try again."));
    } finally {
      setSending(false);
    }
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  const lastOwnId = useMemo(() => [...messages].reverse().find((message) => message.sender_id === viewerId)?.id, [messages, viewerId]);
  const name = conversation.other_name;
  const subtitle = peerTyping ? "Typing…" : peerOnline ? "Active now" : conversation.other_role === "official" ? conversation.other_position || "Barangay official" : "Resident";
  const canSend = !sending && Boolean(text.trim() || file || incidentId);

  return <section className="dm-chat" aria-label={`Conversation with ${name}`}>
    <header className="dm-chat-head">
      <button type="button" className="dm-icon-button dm-back" onClick={onBack} aria-label="Back to conversations"><ArrowLeft size={19} /></button>
      <Avatar name={name} url={conversation.other_avatar_url} size={40} online={peerOnline} />
      <div className="dm-chat-title">
        <strong>{name} <RoleBadge role={conversation.other_role} /></strong>
        <small className={peerTyping || peerOnline ? "dm-live" : undefined} aria-live="polite">{subtitle}</small>
      </div>
    </header>

    <div className="dm-feed" ref={feedRef} onScroll={onFeedScroll} aria-live="polite" aria-busy={status === "loading"}>
      {status === "loading" && <p className="dm-feed-note"><LoaderCircle className="dm-spin" size={16} aria-hidden="true" /> Loading messages…</p>}
      {status === "error" && <p className="dm-error dm-feed-note" role="alert">{loadError}</p>}
      {status === "ready" && messages.length === 0 && <div className="dm-feed-empty">
        <Avatar name={name} url={conversation.other_avatar_url} size={64} />
        <strong>{name}</strong>
        <p>Say hello{viewerRole === "resident" ? " or ask about one of your reports" : ""}. Only you and {name} can see this conversation.</p>
      </div>}
      {messages.map((message, index) => {
        const previous = messages[index - 1];
        const next = messages[index + 1];
        const mine = message.sender_id === viewerId;
        const time = new Date(message.created_at).getTime();
        const newDay = !previous || new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();
        const showTime = newDay || time - new Date(previous!.created_at).getTime() > TIME_GAP_MS;
        const groupedWithPrevious = !showTime && previous?.sender_id === message.sender_id && time - new Date(previous.created_at).getTime() < GROUP_GAP_MS;
        const groupedWithNext = next && next.sender_id === message.sender_id && new Date(next.created_at).getTime() - time < GROUP_GAP_MS
          && new Date(next.created_at).toDateString() === new Date(message.created_at).toDateString();
        const imageUrl = message.attachment_url ? imageUrls[message.attachment_url] : undefined;
        return <Fragment key={message.id}>
          {showTime && <p className="dm-time-sep"><span>{newDay ? dayLabel(message.created_at) : ""}{newDay ? " · " : ""}{clockTime(message.created_at)}</span></p>}
          <div className={`dm-row ${mine ? "mine" : "theirs"} ${groupedWithPrevious ? "joined-top" : ""} ${groupedWithNext ? "joined-bottom" : ""}`}>
            {!mine && <span className="dm-row-avatar">{!groupedWithNext && <Avatar name={name} url={conversation.other_avatar_url} size={28} />}</span>}
            <div className="dm-bubble-stack" title={clockTime(message.created_at)}>
              {message.attachment_url && (imageUrl
                ? <a className="dm-image" href={imageUrl} target="_blank" rel="noreferrer"><img src={imageUrl} alt="Photo attachment" loading="lazy" /></a>
                : <span className="dm-image dm-image-loading">Loading photo…</span>)}
              {message.incident_id && <IncidentCard incident={incidents[message.incident_id]} onOpen={onOpenIncident ? () => onOpenIncident(message.incident_id!) : undefined} />}
              {message.content && <p className="dm-bubble">{message.content}</p>}
            </div>
          </div>
          {mine && message.id === lastOwnId && <p className="dm-receipt">{message.is_read ? `Seen${message.read_at ? ` ${clockTime(message.read_at)}` : ""}` : "Sent"}</p>}
        </Fragment>;
      })}
      {peerTyping && <div className="dm-row theirs"><span className="dm-row-avatar"><Avatar name={name} url={conversation.other_avatar_url} size={28} /></span><p className="dm-bubble dm-typing" aria-label={`${name} is typing`}><span /><span /><span /></p></div>}
    </div>

    <form className="dm-composer" onSubmit={(event) => void send(event)}>
      {(incidentId || file) && <div className="dm-chips">
        {incidentId && <div className="dm-chip dm-chip-incident">
          <IncidentCard incident={incidents[incidentId]} compact />
          <button type="button" className="dm-chip-remove" onClick={() => setIncidentId(null)} aria-label="Remove linked report"><X size={14} /></button>
        </div>}
        {file && <div className="dm-chip dm-chip-image">
          {preview && <img src={preview} alt="Selected photo" />}
          <button type="button" className="dm-chip-remove" onClick={() => setAttachment(null)} aria-label="Remove photo"><X size={14} /></button>
        </div>}
      </div>}
      {sendError && <p className="dm-error" role="alert">{sendError}</p>}
      <div className="dm-composer-row">
        <input ref={fileInputRef} type="file" accept={ATTACHMENT_TYPES.join(",")} hidden onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = ""; }} />
        <button type="button" className="dm-icon-button" onClick={() => fileInputRef.current?.click()} disabled={sending} aria-label="Attach a photo" title="Attach a photo"><ImagePlus size={19} /></button>
        <div className="dm-picker-anchor">
          <button type="button" className={`dm-icon-button ${pickerOpen ? "active" : ""}`} onClick={() => setPickerOpen((open) => !open)} disabled={sending} aria-label="Link an incident report" title="Link an incident report" aria-expanded={pickerOpen}><Link2 size={19} /></button>
          {pickerOpen && <IncidentPicker viewerId={viewerId} viewerRole={viewerRole} peerId={conversation.other_id} peerName={name}
            onPick={(incident) => { setIncidents((current) => ({ ...current, [incident.id]: incident })); setIncidentId(incident.id); setPickerOpen(false); textareaRef.current?.focus(); }}
            onClose={() => setPickerOpen(false)} />}
        </div>
        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          maxLength={2000}
          placeholder={`Message ${name}`}
          aria-label={`Message ${name}`}
          onChange={(event) => { setText(event.target.value); autosize(); setTyping(Boolean(event.target.value)); }}
          onKeyDown={onComposerKeyDown}
          onBlur={() => setTyping(false)}
        />
        <button type="submit" className="dm-send" disabled={!canSend} aria-label="Send message">
          {sending ? <LoaderCircle className="dm-spin" size={18} aria-hidden="true" /> : <SendHorizontal size={18} aria-hidden="true" />}
        </button>
      </div>
      <p className="dm-composer-hint">Enter to send · Shift+Enter for a new line</p>
    </form>
  </section>;
}
