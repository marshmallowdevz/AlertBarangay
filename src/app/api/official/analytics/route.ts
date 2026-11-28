import { computeAnalytics, type AnalyticsIncident, type StatusChange } from "@/lib/analytics";
import { requireStaffApi } from "@/lib/auth/require-staff-api";
import { jsonError } from "@/lib/http";

const allowedRanges = [7, 30, 90, 365];
const PAGE = 1000;
const MAX_ROWS = 10_000;
const ID_BATCH = 200;

type AdminClient = Extract<Awaited<ReturnType<typeof requireStaffApi>>, { admin: unknown }>["admin"];

export async function GET(request: Request) {
  const access = await requireStaffApi();
  if ("response" in access) return access.response;

  const requested = Number(new URL(request.url).searchParams.get("days"));
  const days = allowedRanges.includes(requested) ? requested : 30;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const incidents: AnalyticsIncident[] = [];
  // Last change per incident. Staff can only change an incident's status, so for a resolved
  // report this is when it was resolved.
  const updatedAt = new Map<string, string>();
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await access.admin.from("incidents").select("*")
      .gte("created_at", since).order("created_at", { ascending: true }).range(from, from + PAGE - 1);
    if (error) {
      console.error("Analytics incident lookup failed", { code: error.code, message: error.message });
      return jsonError("Report analytics could not be loaded.", 500);
    }
    for (const row of data ?? []) if (row.updated_at) updatedAt.set(row.id, row.updated_at);
    incidents.push(...((data ?? []) as AnalyticsIncident[]).map((row) => ({
      id: row.id, type: row.type, status: row.status, lat: row.lat, lng: row.lng, location_text: row.location_text ?? null, created_at: row.created_at,
    })));
    if (!data || data.length < PAGE) break;
  }

  const ids = incidents.map((item) => item.id);
  const history = await loadStatusHistory(access.admin, ids);
  const firstDispatch = await loadFirstDispatches(access.admin, ids);

  // Response times come from the status log (migration 20261125011318). Incidents without log
  // rows (older reports, or a database without the table) fall back to their first dispatch as
  // the response and, once resolved, their last update as the resolution.
  const logged = new Set(history.map((change) => change.incident_id));
  for (const incident of incidents) {
    if (logged.has(incident.id)) continue;
    const dispatchedAt = firstDispatch.get(incident.id);
    const lastUpdate = updatedAt.get(incident.id);
    if (dispatchedAt) history.push({ incident_id: incident.id, new_status: "responding", created_at: dispatchedAt });
    else if (incident.status === "responding" && lastUpdate) history.push({ incident_id: incident.id, new_status: "responding", created_at: lastUpdate });
    if (incident.status === "resolved" && lastUpdate) history.push({ incident_id: incident.id, new_status: "resolved", created_at: lastUpdate });
  }

  return Response.json(
    { analytics: computeAnalytics(incidents, history, days) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Status log rows for these incidents; empty when the log table isn't available. */
async function loadStatusHistory(admin: AdminClient, ids: string[]) {
  const history: StatusChange[] = [];
  for (let index = 0; index < ids.length; index += ID_BATCH) {
    const { data, error } = await admin.from("incident_status_history")
      .select("incident_id,new_status,created_at").in("incident_id", ids.slice(index, index + ID_BATCH));
    if (error) return [];
    history.push(...((data ?? []) as StatusChange[]));
  }
  return history;
}

/** Earliest dispatch time per incident; empty when the dispatch table isn't available. */
async function loadFirstDispatches(admin: AdminClient, ids: string[]) {
  const first = new Map<string, string>();
  for (let index = 0; index < ids.length; index += ID_BATCH) {
    const { data, error } = await admin.from("incident_dispatches")
      .select("incident_id,created_at").in("incident_id", ids.slice(index, index + ID_BATCH));
    if (error) return new Map<string, string>();
    for (const row of (data ?? []) as { incident_id: string; created_at: string }[]) {
      const current = first.get(row.incident_id);
      if (!current || row.created_at < current) first.set(row.incident_id, row.created_at);
    }
  }
  return first;
}
