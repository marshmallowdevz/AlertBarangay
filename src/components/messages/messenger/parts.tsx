"use client";

import { ChevronRight, FileWarning, MapPin } from "lucide-react";
import { incidentTypeLabel, initials, type DmRole, type IncidentSummary } from "./dm";

export function Avatar({ name, url, size = 40, online = false }: { name: string; url: string | null; size?: number; online?: boolean }) {
  return <span className="dm-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
    {url ? <img src={url} alt="" /> : initials(name)}
    {online && <span className="dm-online-dot" />}
  </span>;
}

export function RoleBadge({ role }: { role: DmRole }) {
  return <span className={`dm-role dm-role-${role}`}>{role === "official" ? "Official" : "Resident"}</span>;
}

const statusLabels: Record<string, string> = { pending: "Pending", responding: "Responding", resolved: "Resolved" };

export function StatusPill({ status }: { status: string }) {
  return <span className={`dm-status dm-status-${status}`}>{statusLabels[status] ?? status}</span>;
}

/** Compact incident preview. With onOpen it is a button that opens the report. */
export function IncidentCard({ incident, onOpen, compact = false }: { incident: IncidentSummary | undefined; onOpen?: () => void; compact?: boolean }) {
  if (!incident) {
    return <span className="dm-incident dm-incident-loading"><FileWarning size={15} aria-hidden="true" />Loading report…</span>;
  }
  const body = <>
    <span className="dm-incident-icon"><FileWarning size={16} aria-hidden="true" /></span>
    <span className="dm-incident-main">
      <span className="dm-incident-title">
        <strong>{incidentTypeLabel(incident.type)}</strong>
        <StatusPill status={incident.status} />
      </span>
      <span className="dm-incident-meta">
        {incident.eid} · {new Date(incident.created_at).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
      </span>
      {!compact && incident.location_text && <span className="dm-incident-meta"><MapPin size={11} aria-hidden="true" />{incident.location_text}</span>}
    </span>
    {onOpen && <ChevronRight className="dm-incident-chevron" size={16} aria-hidden="true" />}
  </>;
  return onOpen
    ? <button type="button" className="dm-incident" onClick={onOpen} aria-label={`Open ${incidentTypeLabel(incident.type)} report ${incident.eid}`}>{body}</button>
    : <span className="dm-incident">{body}</span>;
}
