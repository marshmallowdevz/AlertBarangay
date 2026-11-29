"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { errorMessage, fetchJson } from "@/lib/fetch-json";
import { CircleAlert, EyeOff, Megaphone, PenLine, Plus, Search, Send, Trash2, X } from "lucide-react";
import { LoadingButton } from "@/components/ui/loading-button";
import { toast } from "@/lib/ui/toast";
import { useModalDismiss } from "@/lib/hooks/use-dismiss";
import { peekAnnouncementDraft, subscribeAnnouncementDrafts, takeAnnouncementDraft } from "@/lib/chat/announcement-draft";

type Announcement = { id: string; title: string; body: string; is_published: boolean; created_at: string; updated_at: string; published_at: string | null; author?: { name: string; role: "admin" | "official" | "resident" | null } | null };
type StatusFilter = "all" | "published" | "draft";

const roleLabel = (role: NonNullable<Announcement["author"]>["role"]) =>
  role === "admin" ? "Admin" : role === "official" ? "Official" : role === "resident" ? "Resident" : "";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";

const fullDate = (value: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

/** "Today", "Yesterday", "3 days ago", then a short date. */
function friendlyDate(value: string) {
  const date = new Date(value);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(new Date()) - startOf(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }).format(date);
}

const LONG_BODY = 220;
type Draft = { title: string; body: string; is_published: boolean };
const emptyDraft: Draft = { title: "", body: "", is_published: false };
const fetchAnnouncements = () => fetchJson<{ announcements?: Announcement[] }>("/api/admin/announcements");

export function AnnouncementsDashboard() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft>(() => { const queued = peekAnnouncementDraft(); return queued ? { title: queued.title, body: queued.body, is_published: false } : emptyDraft; });
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [formOpen, setFormOpen] = useState(() => peekAnnouncementDraft() !== null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const counts = useMemo(() => {
    const published = items.filter((item) => item.is_published).length;
    return { all: items.length, published, draft: items.length - published };
  }, [items]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) =>
      (filter === "all" || (filter === "published") === item.is_published)
      && (!needle || `${item.title} ${item.body} ${item.author?.name ?? ""}`.toLowerCase().includes(needle)));
  }, [items, filter, query]);

  const toggleExpanded = (id: string) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setItems((await fetchAnnouncements()).announcements ?? []); }
    catch (cause) { setError(errorMessage(cause, "Unable to load announcements.")); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    fetchAnnouncements()
      .then((result) => { if (active) setItems(result.announcements ?? []); })
      .catch((cause) => { if (active) setError(errorMessage(cause, "Unable to load announcements.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  // A draft from AlertBarangay AI ("Use in New announcement") opens the form prefilled.
  // Arriving from another page, the initial state above already holds it; here it is
  // cleared, and drafts sent while this page is open are picked up.
  useEffect(() => {
    takeAnnouncementDraft();
    return subscribeAnnouncementDrafts(() => {
      const next = takeAnnouncementDraft();
      if (!next) return;
      setEditing(null); setError("");
      setDraft({ title: next.title, body: next.body, is_published: false });
      setFormOpen(true);
    });
  }, []);

  function openCreate() { setEditing(null); setDraft(emptyDraft); setError(""); setFormOpen(true); }
  function openEdit(item: Announcement) { setEditing(item); setDraft({ title: item.title, body: item.body, is_published: item.is_published }); setError(""); setFormOpen(true); }
  // Escape or a backdrop press closes the form, except while it is saving.
  const formBackdrop = useModalDismiss(formOpen, closeForm, { busy: saving });
  function closeForm() { if (!saving) { setEditing(null); setDraft(emptyDraft); setError(""); setFormOpen(false); } }

  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const response = await fetch(editing ? `/api/admin/announcements/${editing.id}` : "/api/admin/announcements", {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save announcement.");
      setEditing(null); setDraft(emptyDraft); setFormOpen(false); toast.success(editing ? "Announcement updated." : "Announcement created.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save announcement."); }
    finally { setSaving(false); }
  }

  async function remove(item: Announcement) {
    if (!window.confirm(`Delete “${item.title}”? This cannot be undone.`)) return;
    const response = await fetch(`/api/admin/announcements/${item.id}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) { setError(result.error || "Unable to delete announcement."); return; }
    toast.success("Announcement deleted."); void load();
  }

  async function togglePublish(item: Announcement) {
    const response = await fetch(`/api/admin/announcements/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: item.title, body: item.body, is_published: !item.is_published }) });
    const result = await response.json();
    if (!response.ok) { setError(result.error || "Unable to update announcement."); return; }
    toast.success(item.is_published ? "Announcement unpublished." : "Announcement published to connected dashboards."); void load();
  }

  return <div className="page-wrap">
    <div className="topline"><div className="breadcrumb"><strong>Announcements</strong></div></div>
    <div className="page-heading ann-heading">
      <div><div className="eyebrow">COMMUNITY UPDATES</div><h1>Announcements</h1><p className="subtitle">Create updates and publish them for connected AlertBarangay dashboards.</p></div>
      <button type="button" className="button primary ann-new" onClick={openCreate}><Plus size={16} />New announcement</button>
    </div>
    {error && !editing && <div className="inline-error announcement-error"><CircleAlert size={15} />{error}<button onClick={() => void load()}>Try again</button></div>}
    {!loading && !error && items.length > 0 && <div className="ann-toolbar">
      <div className="ann-tabs" role="tablist" aria-label="Filter announcements">
        {(["all", "published", "draft"] as const).map((value) => <button key={value} type="button" role="tab" aria-selected={filter === value} className={`ann-tab ${filter === value ? "active" : ""}`} onClick={() => setFilter(value)}>
          {value === "all" ? "All" : value === "published" ? "Published" : "Drafts"}<span className="ann-tab-count">{counts[value]}</span>
        </button>)}
      </div>
      <label className="ann-search"><Search size={15} aria-hidden="true" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search announcements" aria-label="Search announcements" /></label>
    </div>}
    {loading ? <div className="announcement-list">{[0, 1, 2, 3].map((key) => <div key={key} className="announcement-card ann-skeleton"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>)}</div>
      : error ? null
      : !items.length ? <div className="empty-state announcement-empty"><div className="empty-icon"><Megaphone size={20} /></div><strong>No announcements yet</strong><p>Share an update with your community by creating your first announcement.</p><button className="button primary" style={{ marginTop: 14 }} onClick={openCreate}><Plus size={15} />Create announcement</button></div>
      : !visible.length ? <div className="empty-state announcement-empty"><div className="empty-icon"><Search size={20} /></div><strong>No matching announcements</strong><p>Try a different search or filter.</p><button className="button secondary" style={{ marginTop: 14 }} onClick={() => { setQuery(""); setFilter("all"); }}>Clear filters</button></div>
      : <div className="announcement-list">{visible.map((item) => {
        const isLong = item.body.length > LONG_BODY || item.body.split("\n").length > 4;
        const isOpen = expanded.has(item.id);
        const role = item.author ? roleLabel(item.author.role) : "";
        return <article className={`announcement-card ${item.is_published ? "is-published" : "is-draft"}`} key={item.id}>
          <div className="announcement-card-top">
            <span className={`announcement-status ${item.is_published ? "published" : "draft"}`}><span />{item.is_published ? "Published" : "Draft"}</span>
            <time dateTime={item.created_at} title={fullDate(item.created_at)}>{friendlyDate(item.created_at)}</time>
          </div>
          <h2>{item.title}</h2>
          <p className={`announcement-body ${isLong && !isOpen ? "clamped" : ""}`}>{item.body}</p>
          {isLong && <button type="button" className="ann-more" onClick={() => toggleExpanded(item.id)} aria-expanded={isOpen}>{isOpen ? "Show less" : "Read more"}</button>}
          <div className="announcement-card-foot">
            <div className="ann-author">
              <span className="ann-author-avatar" aria-hidden="true">{initials(item.author?.name ?? "")}</span>
              <span className="ann-author-name">{item.author?.name ?? "Unknown"}</span>
              {role && <span className={`ann-role ${item.author?.role ?? ""}`}>{role}</span>}
            </div>
            <div className="announcement-card-actions">
              <button type="button" className="ann-action" onClick={() => openEdit(item)}><PenLine size={14} />Edit</button>
              <button type="button" className="ann-action" onClick={() => void togglePublish(item)}>{item.is_published ? <><EyeOff size={14} />Unpublish</> : <><Send size={14} />Publish</>}</button>
              <button type="button" className="ann-action danger" onClick={() => void remove(item)} aria-label={`Delete “${item.title}”`} title="Delete"><Trash2 size={14} /></button>
            </div>
          </div>
        </article>;
      })}</div>}
    {formOpen && <div className="modal-backdrop" role="presentation" {...formBackdrop}><section className="modal announcement-modal" role="dialog" aria-modal="true" aria-labelledby="announcement-dialog-title"><form onSubmit={(event) => void save(event)}>
      <div className="modal-head"><div><h2 id="announcement-dialog-title">{editing ? "Edit announcement" : "New announcement"}</h2><p>Write a clear update for the community.</p></div><button type="button" className="close-button" onClick={closeForm} aria-label="Close"><X size={17} /></button></div>
      <div className="modal-body announcement-form"><label className="field"><span>Title</span><input required maxLength={180} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="e.g. Barangay assembly schedule" /></label><label className="field"><span>Announcement</span><textarea required maxLength={10000} rows={7} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} placeholder="Share the details residents need to know…" /></label><label className="publish-check"><input type="checkbox" checked={draft.is_published} onChange={(event) => setDraft({ ...draft, is_published: event.target.checked })} /><span><strong>Publish now</strong><small>Make this announcement available to connected dashboards.</small></span></label>{error && <div className="inline-error">{error}</div>}</div>
      <div className="modal-foot"><button type="button" className="button secondary" onClick={closeForm} disabled={saving}>Cancel</button><LoadingButton className="button primary" loading={saving} loadingText={editing ? "Saving…" : "Publishing…"}>{editing ? "Save changes" : "Create announcement"}</LoadingButton></div>
    </form></section></div>}
  </div>;
}
