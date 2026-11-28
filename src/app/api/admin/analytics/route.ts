import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAdminUserDirectory } from "@/lib/admin/user-directory";
import { jsonError } from "@/lib/http";
import { adminAccessResponse, requireAdmin } from "@/lib/supabase/guard";
import {
  computeSystemAnalytics, isSystemAnalyticsRange, manilaDayKey, rangeStartKey,
  type AnalyticsAuditEvent, type HealthCheck,
} from "@/lib/admin/system-analytics";

const PAGE = 1000;
const MAX_AUDIT_ROWS = 20_000;

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Exact row count without reading any rows. Null when the table can't be read. */
async function countRows(admin: AdminClient, table: string, filter?: (query: ReturnType<ReturnType<AdminClient["from"]>["select"]>) => typeof query) {
  let query = admin.from(table).select("*", { count: "exact", head: true });
  if (filter) query = filter(query);
  const { count, error } = await query;
  if (error) {
    console.error("System analytics count failed", { table, code: error.code, message: error.message });
    return null;
  }
  return count ?? 0;
}

async function latestCreatedAt(admin: AdminClient, table: string) {
  const { data, error } = await admin.from(table).select("created_at").order("created_at", { ascending: false }).limit(1).maybeSingle();
  return error ? null : (data?.created_at as string | undefined) ?? null;
}

/** System administration and adoption metrics. No incident or report content is read. */
export async function GET(request: Request) {
  const access = await requireAdmin();
  if (!access.ok) return adminAccessResponse(access);

  const requested = Number(new URL(request.url).searchParams.get("days"));
  const days = isSystemAnalyticsRange(requested) ? requested : 30;
  const now = new Date();
  const since = `${rangeStartKey(manilaDayKey(now)!, days)}T00:00:00+08:00`;
  const admin = createSupabaseAdminClient();

  let users;
  try {
    ({ users } = await getAdminUserDirectory());
  } catch (error) {
    console.error("System analytics user lookup failed", error);
    return jsonError("Account data could not be loaded.", 500);
  }

  const auditEvents: AnalyticsAuditEvent[] = [];
  let auditReadable = true;
  for (let from = 0; from < MAX_AUDIT_ROWS; from += PAGE) {
    const { data, error } = await admin.from("audit_logs").select("action,details,created_at")
      .gte("created_at", since).order("created_at", { ascending: true }).range(from, from + PAGE - 1);
    if (error) {
      console.error("System analytics audit lookup failed", { code: error.code, message: error.message });
      auditReadable = false;
      break;
    }
    auditEvents.push(...(data as AnalyticsAuditEvent[]));
    if (data.length < PAGE) break;
  }

  const [profiles, auditTotal, announcementsTotal, announcementsLive, announcementsPublished, notificationsSent, adminFeedEvents, lastNotification, lastAdminEvent] = await Promise.all([
    countRows(admin, "profiles"),
    countRows(admin, "audit_logs"),
    countRows(admin, "announcements"),
    countRows(admin, "announcements", (query) => query.eq("is_published", true)),
    countRows(admin, "announcements", (query) => query.gte("published_at", since)),
    countRows(admin, "notifications", (query) => query.gte("created_at", since)),
    countRows(admin, "admin_notifications", (query) => query.gte("created_at", since)),
    latestCreatedAt(admin, "notifications"),
    latestCreatedAt(admin, "admin_notifications"),
  ]);

  const unavailable = "Unavailable";
  const health: HealthCheck[] = [
    { key: "accounts", label: "Auth accounts", ok: true, value: `${users.length.toLocaleString()} accounts` },
    { key: "profiles", label: "Profiles table", ok: profiles !== null, value: profiles === null ? unavailable : `${profiles.toLocaleString()} records` },
    { key: "audit", label: "Audit log", ok: auditTotal !== null && auditReadable, value: auditTotal === null ? unavailable : `${auditTotal.toLocaleString()} records` },
    { key: "announcements", label: "Announcements", ok: announcementsTotal !== null, value: announcementsTotal === null ? unavailable : `${(announcementsLive ?? 0).toLocaleString()} live · ${announcementsTotal.toLocaleString()} total` },
    { key: "notifications", label: "Resident & official notifications", ok: notificationsSent !== null, value: notificationsSent === null ? unavailable : `${notificationsSent.toLocaleString()} sent in period`, lastAt: lastNotification },
    { key: "admin-feed", label: "Admin activity feed", ok: adminFeedEvents !== null, value: adminFeedEvents === null ? unavailable : `${adminFeedEvents.toLocaleString()} events in period`, lastAt: lastAdminEvent },
  ];

  const analytics = computeSystemAnalytics({ users, auditEvents, announcementsPublished: announcementsPublished ?? 0, health, days, now });
  return Response.json({ analytics }, { headers: { "Cache-Control": "no-store" } });
}
