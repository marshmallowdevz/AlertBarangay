"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { usePopoverDismiss } from "@/lib/hooks/use-dismiss";
import { describeError, dmClient, INCIDENT_COLUMNS, incidentTypeLabel, type DmRole, type IncidentSummary } from "./dm";
import { IncidentCard } from "./parts";

/**
 * Compact report picker for the composer. Residents see their own reports; officials see the
 * other person's reports first, then recent reports across the barangay.
 */
export function IncidentPicker({ viewerId, viewerRole, peerId, peerName, onPick, onClose }: {
  viewerId: string;
  viewerRole: DmRole;
  peerId: string;
  peerName: string;
  onPick: (incident: IncidentSummary) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [sections, setSections] = useState<{ title: string; items: IncidentSummary[] }[] | null>(null);
  const [error, setError] = useState("");
  usePopoverDismiss(true, onClose, rootRef);

  useEffect(() => {
    let active = true;
    (async () => {
      const supabase = dmClient();
      const recent = (reporter?: string, excludeReporter?: string) => {
        let request = supabase.from("incidents").select(INCIDENT_COLUMNS).order("created_at", { ascending: false }).limit(25);
        if (reporter) request = request.eq("reporter_id", reporter);
        if (excludeReporter) request = request.neq("reporter_id", excludeReporter);
        return request;
      };
      const results = viewerRole === "resident"
        ? [{ title: "Your reports", query: recent(viewerId) }]
        : [{ title: `Reported by ${peerName}`, query: recent(peerId) }, { title: "Recent in the barangay", query: recent(undefined, peerId) }];
      const responses = await Promise.all(results.map((item) => item.query));
      if (!active) return;
      const failed = responses.find((response) => response.error);
      if (failed?.error) { setError(describeError(failed.error, "Reports couldn't be loaded.")); return; }
      setSections(results.map((item, index) => ({ title: item.title, items: (responses[index].data ?? []) as IncidentSummary[] })));
    })();
    return () => { active = false; };
  }, [viewerId, viewerRole, peerId, peerName]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!sections || !needle) return sections;
    return sections.map((section) => ({
      ...section,
      items: section.items.filter((item) => [item.eid, incidentTypeLabel(item.type), item.status, item.location_text ?? "", item.description ?? ""].join(" ").toLowerCase().includes(needle)),
    }));
  }, [sections, query]);

  return <div className="dm-picker" ref={rootRef} role="dialog" aria-label="Link an incident report">
    <div className="dm-picker-head">
      <strong>Link a report</strong>
      <button type="button" className="dm-icon-button" onClick={onClose} aria-label="Close"><X size={16} /></button>
    </div>
    <label className="dm-search">
      <Search size={14} aria-hidden="true" />
      <input autoFocus type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by type, code or place" aria-label="Search reports" />
    </label>
    <div className="dm-picker-list">
      {error && <p className="dm-error" role="alert">{error}</p>}
      {!error && !filtered && <p className="dm-muted">Loading reports…</p>}
      {filtered?.map((section) => <div key={section.title} className="dm-picker-section">
        <h4>{section.title}</h4>
        {section.items.length === 0
          ? <p className="dm-muted">{query ? "No matching reports." : "No reports yet."}</p>
          : section.items.map((item) => <div key={item.id} className="dm-picker-item"><IncidentCard incident={item} compact onOpen={() => onPick(item)} /></div>)}
      </div>)}
    </div>
  </div>;
}
