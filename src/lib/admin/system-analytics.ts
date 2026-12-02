import type { UserRole } from "@/types/user";

export const SYSTEM_ANALYTICS_RANGES = [7, 30, 90, 365] as const;
export type SystemAnalyticsRange = (typeof SYSTEM_ANALYTICS_RANGES)[number];

export type AnalyticsUser = { role: UserRole; is_active: boolean; created_at: string; last_sign_in_at: string | null };
export type AnalyticsAuditEvent = { action: string; details: Record<string, unknown> | null; created_at: string };

export type AuditCategory =
  | "account_created" | "account_create_failed" | "role_change" | "status_change" | "account_update"
  | "password_reset" | "account_deleted" | "other";

export const auditCategoryLabels: Record<AuditCategory, string> = {
  account_created: "Accounts created",
  account_create_failed: "Failed account creations",
  role_change: "Role updates",
  status_change: "Status changes",
  account_update: "Other account edits",
  password_reset: "Password resets",
  account_deleted: "Account deletions",
  other: "Other events",
};

/** One row of the platform status card. Counts only; never record content. */
export type HealthCheck = { key: string; label: string; ok: boolean; value: string; detail?: string; lastAt?: string | null };

export type SystemAnalytics = {
  rangeDays: SystemAnalyticsRange;
  /** First and last day keys (YYYY-MM-DD, Asia/Manila) the numbers cover. */
  from: string;
  to: string;
  bucket: "day" | "month";
  kpis: { activeUsers: number; newAccounts: number; totalUsers: number; activatedUsers: number; activationRate: number | null; auditEvents: number };
  /** Per bucket: accounts created, and users whose most recent sign-in fell in that bucket. */
  activity: { key: string; signups: number; active: number }[];
  distribution: { total: number; roles: Record<UserRole, number>; status: { active: number; disabled: number } };
  audit: { category: AuditCategory; label: string; count: number }[];
  announcementsPublished: number;
  health: HealthCheck[];
};

// Barangay days run on Philippine time; en-CA formats as YYYY-MM-DD.
const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });

export function manilaDayKey(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : manilaDay.format(date);
}

function addDays(key: string, days: number) {
  return new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function addMonths(monthKey: string, months: number) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return date.toISOString().slice(0, 7);
}

export function isSystemAnalyticsRange(value: number): value is SystemAnalyticsRange {
  return (SYSTEM_ANALYTICS_RANGES as readonly number[]).includes(value);
}

/** The first day covered. 12 months starts at the first of the month 11 months back, so monthly bars are whole. */
export function rangeStartKey(todayKey: string, days: SystemAnalyticsRange) {
  return days === 365 ? `${addMonths(todayKey.slice(0, 7), -11)}-01` : addDays(todayKey, -(days - 1));
}

/** One category per event so the breakdown adds up to the audit event total. */
export function classifyAuditEvent({ action, details }: Pick<AnalyticsAuditEvent, "action" | "details">): AuditCategory {
  switch (action) {
    case "user.create": return "account_created";
    case "user.create_failed": return "account_create_failed";
    case "user.password_reset": return "password_reset";
    case "user.delete": return "account_deleted";
    case "user.update": {
      // Older rows have no previous_* values, so the kind of change is unknown.
      if (details && "previous_role" in details && details.previous_role !== details.role) return "role_change";
      if (details && "previous_is_active" in details && details.previous_is_active !== details.is_active) return "status_change";
      return "account_update";
    }
    default: return "other";
  }
}

export function computeSystemAnalytics({ users, auditEvents, announcementsPublished, health, days, now = new Date() }: {
  users: AnalyticsUser[];
  auditEvents: AnalyticsAuditEvent[];
  announcementsPublished: number;
  health: HealthCheck[];
  days: SystemAnalyticsRange;
  now?: Date;
}): SystemAnalytics {
  const to = manilaDayKey(now)!;
  const from = rangeStartKey(to, days);
  const bucket = days === 365 ? "month" : "day";
  const inRange = (key: string | null): key is string => key !== null && key >= from && key <= to;
  const bucketOf = (key: string) => (bucket === "month" ? key.slice(0, 7) : key);

  const activity = new Map<string, { key: string; signups: number; active: number }>();
  if (bucket === "month") {
    for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = addMonths(month, 1)) activity.set(month, { key: month, signups: 0, active: 0 });
  } else {
    for (let day = from; day <= to; day = addDays(day, 1)) activity.set(day, { key: day, signups: 0, active: 0 });
  }

  const roles: Record<UserRole, number> = { resident: 0, official: 0, admin: 0 };
  const status = { active: 0, disabled: 0 };
  let newAccounts = 0;
  let activeUsers = 0;
  let activatedUsers = 0;
  for (const user of users) {
    roles[user.role] += 1;
    status[user.is_active ? "active" : "disabled"] += 1;
    const created = manilaDayKey(user.created_at);
    if (inRange(created)) { newAccounts += 1; activity.get(bucketOf(created))!.signups += 1; }
    if (user.last_sign_in_at) {
      activatedUsers += 1;
      const signedIn = manilaDayKey(user.last_sign_in_at);
      if (inRange(signedIn)) { activeUsers += 1; activity.get(bucketOf(signedIn))!.active += 1; }
    }
  }

  const auditCounts = new Map<AuditCategory, number>();
  let auditTotal = 0;
  for (const event of auditEvents) {
    if (!inRange(manilaDayKey(event.created_at))) continue;
    auditTotal += 1;
    const category = classifyAuditEvent(event);
    auditCounts.set(category, (auditCounts.get(category) ?? 0) + 1);
  }

  return {
    rangeDays: days,
    from,
    to,
    bucket,
    kpis: {
      activeUsers,
      newAccounts,
      totalUsers: users.length,
      activatedUsers,
      activationRate: users.length ? activatedUsers / users.length : null,
      auditEvents: auditTotal,
    },
    activity: [...activity.values()],
    distribution: { total: users.length, roles, status },
    audit: [...auditCounts].map(([category, count]) => ({ category, label: auditCategoryLabels[category], count })).sort((a, b) => b.count - a.count),
    announcementsPublished,
    health,
  };
}
