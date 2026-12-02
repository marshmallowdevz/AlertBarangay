"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, Search, SquarePen } from "lucide-react";
import { describeError, dmClient, relativeStamp, type Contact, type Conversation, type DmRole, type MessengerRequest } from "./dm";
import { useDmPresence } from "./presence";
import { Avatar, RoleBadge } from "./parts";
import { ChatPane } from "./chat-pane";
import { NewMessageDialog } from "./new-message-dialog";
import "./messenger.css";

/**
 * Messenger-style direct messages between residents and barangay officials.
 * Lives inside each dashboard's existing Message tab. Admins have no access (RLS).
 */
export function Messenger({ viewerId, viewerRole, request, onOpenIncident, className = "" }: {
  viewerId: string;
  viewerRole: DmRole;
  /** Deep link from a report: open a person's thread and/or pre-attach an incident. */
  request?: MessengerRequest | null;
  /** Opens a report's details from an incident card. */
  onOpenIncident?: (incidentId: string) => void;
  className?: string;
}) {
  const supabase = dmClient();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "error">("loading");
  const [listError, setListError] = useState("");
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  // Incident to pre-attach, tied to the conversation it was requested for.
  const [attach, setAttach] = useState<{ conversationId: string; incidentId: string } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [pendingIncidentId, setPendingIncidentId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  const online = useDmPresence(viewerId);
  // Clock for the relative timestamps in the list, refreshed every minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const loadConversations = useCallback(async () => {
    const { data, error } = await supabase.rpc("dm_list_conversations");
    if (error) {
      setListError(describeError(error, "Conversations couldn't be loaded."));
      setListStatus("error");
      return [] as Conversation[];
    }
    const rows = (data ?? []) as Conversation[];
    setConversations(rows);
    setListStatus("ready");
    return rows;
  }, [supabase]);

  // Debounced refresh for bursts of realtime events and read receipts.
  const refreshSoon = useCallback(() => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => { void loadConversations(); }, 300);
  }, [loadConversations]);

  useEffect(() => {
    const first = setTimeout(() => { void loadConversations(); }, 0);
    const channel = supabase.channel(`dm-inbox-${viewerId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, refreshSoon)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages" }, refreshSoon)
      .subscribe();
    return () => { clearTimeout(first); clearTimeout(reloadTimer.current); void supabase.removeChannel(channel); };
  }, [supabase, viewerId, loadConversations, refreshSoon]);

  const openWith = useCallback(async (peerId: string, incidentId?: string | null) => {
    setOpening(true);
    setOpenError("");
    const { data, error } = await supabase.rpc("dm_open_conversation", { p_other: peerId });
    if (error || !data) {
      setOpening(false);
      setOpenError(describeError(error, "That conversation couldn't be opened."));
      return false;
    }
    const conversationId = data as string;
    await loadConversations();
    setActiveId(conversationId);
    setAttach(incidentId ? { conversationId, incidentId } : null);
    setOpening(false);
    return true;
  }, [supabase, loadConversations]);

  // Deep links from report details ("Message resident" / "Message an official").
  const handledNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!request || handledNonce.current === request.nonce) return;
    handledNonce.current = request.nonce;
    const timer = setTimeout(() => {
      if (request.peerId) void openWith(request.peerId, request.incidentId);
      else if (request.pickRecipient) { setPendingIncidentId(request.incidentId ?? null); setOpenError(""); setNewOpen(true); }
    }, 0);
    return () => clearTimeout(timer);
  }, [request, openWith]);

  async function pickContact(contact: Contact) {
    const existing = conversations.find((conversation) => conversation.other_id === contact.id);
    if (existing && !pendingIncidentId) {
      setActiveId(existing.id);
      setAttach(null);
      setNewOpen(false);
      return;
    }
    if (await openWith(contact.id, pendingIncidentId)) {
      setNewOpen(false);
      setPendingIncidentId(null);
    }
  }

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return conversations;
    return conversations.filter((conversation) => [conversation.other_name, conversation.other_position ?? "", conversation.last_message_text ?? ""].join(" ").toLowerCase().includes(needle));
  }, [conversations, search]);
  const active = conversations.find((conversation) => conversation.id === activeId) ?? null;
  const activeAttach = active && attach?.conversationId === active.id ? attach.incidentId : null;

  return <div className={`dm ${className}`.trim()}>
    <div className={`dm-layout ${active ? "has-active" : ""}`}>
      <aside className="dm-sidebar" aria-label="Conversations">
        <header className="dm-sidebar-head">
          <h2>Messages</h2>
          <button type="button" className="dm-icon-button dm-new" onClick={() => { setPendingIncidentId(null); setOpenError(""); setNewOpen(true); }} aria-label="New message" title="New message"><SquarePen size={18} /></button>
        </header>
        <label className="dm-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search messages" aria-label="Search conversations by name or message" />
        </label>
        <div className="dm-thread-list">
          {listStatus === "loading" && <p className="dm-muted dm-pad">Loading conversations…</p>}
          {listStatus === "error" && <p className="dm-error dm-pad" role="alert">{listError}</p>}
          {listStatus === "ready" && conversations.length === 0 && <div className="dm-empty-list">
            <MessageCircle size={26} aria-hidden="true" />
            <p>No conversations yet.</p>
            <button type="button" className="dm-primary" onClick={() => setNewOpen(true)}>{viewerRole === "resident" ? "Message an official" : "Message a resident"}</button>
          </div>}
          {listStatus === "ready" && conversations.length > 0 && filtered.length === 0 && <p className="dm-muted dm-pad">No conversations match “{search}”.</p>}
          {filtered.map((conversation) => {
            const unread = conversation.unread_count > 0;
            return <button key={conversation.id} type="button" className={`dm-thread ${conversation.id === activeId ? "active" : ""} ${unread ? "unread" : ""}`}
              aria-current={conversation.id === activeId ? "true" : undefined} onClick={() => { setActiveId(conversation.id); setAttach(null); }}>
              <Avatar name={conversation.other_name} url={conversation.other_avatar_url} size={44} online={online.has(conversation.other_id)} />
              <span className="dm-thread-text">
                <span className="dm-thread-top">
                  <strong>{conversation.other_name}</strong>
                  <RoleBadge role={conversation.other_role} />
                  <time>{relativeStamp(conversation.last_message_at ?? conversation.created_at, now)}</time>
                </span>
                <span className="dm-thread-bottom">
                  <span className="dm-thread-preview">{conversation.last_message_text ?? "No messages yet"}</span>
                  {unread && <span className="dm-unread" aria-label={`${conversation.unread_count} unread`}>{conversation.unread_count > 9 ? "9+" : conversation.unread_count}</span>}
                </span>
              </span>
            </button>;
          })}
        </div>
      </aside>

      <div className="dm-main">
        {openError && !newOpen && <p className="dm-error dm-pad" role="alert">{openError}</p>}
        {active
          // Keyed by the requested incident too, so a new "Message about this report" request re-seeds the composer.
          ? <ChatPane key={`${active.id}:${activeAttach ?? ""}`} conversation={active} viewerId={viewerId} viewerRole={viewerRole} peerOnline={online.has(active.other_id)}
            attachIncidentId={activeAttach}
            onBack={() => setActiveId(null)} onOpenIncident={onOpenIncident} onActivity={refreshSoon} />
          : <div className="dm-placeholder">
            <MessageCircle size={34} aria-hidden="true" />
            <strong>{opening ? "Opening conversation…" : "Your messages"}</strong>
            <p>{viewerRole === "resident" ? "Chat privately with your barangay officials." : "Chat privately with residents."} Pick a conversation or start a new one.</p>
          </div>}
      </div>
    </div>

    {newOpen && <NewMessageDialog viewerRole={viewerRole} busy={opening} error={openError}
      onPick={(contact) => void pickContact(contact)} onClose={() => { setNewOpen(false); setPendingIncidentId(null); }} />}
  </div>;
}
