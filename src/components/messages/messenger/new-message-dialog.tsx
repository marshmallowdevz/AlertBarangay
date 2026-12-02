"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { useModalDismiss } from "@/lib/hooks/use-dismiss";
import { describeError, dmClient, type Contact, type DmRole } from "./dm";
import { Avatar } from "./parts";

/** Searchable list of the people the viewer may message: officials for residents, residents for officials. */
export function NewMessageDialog({ viewerRole, busy, error, onPick, onClose }: {
  viewerRole: DmRole;
  busy: boolean;
  error: string;
  onPick: (contact: Contact) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const backdrop = useModalDismiss(true, onClose, { busy });
  const audience = viewerRole === "resident" ? "barangay officials" : "residents";

  // Searches on the server (there may be many residents), debounced while typing.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      const { data, error: rpcError } = await dmClient().rpc("dm_list_contacts", { p_search: query.trim() || null });
      if (!active) return;
      if (rpcError) {
        setLoadError(describeError(rpcError, "People couldn't be loaded."));
        setStatus("error");
        return;
      }
      setContacts((data ?? []) as Contact[]);
      setStatus("ready");
    }, query ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  return <div className="dm-modal-backdrop" role="presentation" {...backdrop}>
    <section className="dm-modal" role="dialog" aria-modal="true" aria-labelledby="dm-new-title">
      <header className="dm-modal-head">
        <div><h2 id="dm-new-title">New message</h2><p>Choose one of the {audience} to message.</p></div>
        <button type="button" className="dm-icon-button" onClick={onClose} disabled={busy} aria-label="Close"><X size={18} /></button>
      </header>
      <label className="dm-search dm-modal-search">
        <Search size={15} aria-hidden="true" />
        <input autoFocus type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={viewerRole === "resident" ? "Search by name or position" : "Search residents by name"} aria-label={`Search ${audience}`} />
      </label>
      {error && <p className="dm-error" role="alert">{error}</p>}
      <div className="dm-contact-list" aria-busy={status === "loading"}>
        {status === "loading" && <p className="dm-muted">Loading…</p>}
        {status === "error" && <p className="dm-error" role="alert">{loadError}</p>}
        {status === "ready" && contacts.length === 0 && <p className="dm-muted">{query ? `No ${audience} match “${query}”.` : `No active ${audience} yet.`}</p>}
        {contacts.map((contact) => <button key={contact.id} type="button" className="dm-contact" disabled={busy} onClick={() => onPick(contact)}>
          <Avatar name={contact.full_name} url={contact.avatar_url} size={38} />
          <span className="dm-contact-text">
            <strong>{contact.full_name}</strong>
            <small>{contact.role === "official" ? contact.position || "Barangay official" : "Resident"}</small>
          </span>
        </button>)}
      </div>
    </section>
  </div>;
}
