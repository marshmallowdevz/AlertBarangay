import { describe, expect, it } from "vitest";
import { classifyAuditEvent, computeSystemAnalytics, rangeStartKey } from "@/lib/admin/system-analytics";

// 2026-11-29 10:00 in Manila.
const now = new Date("2026-11-29T02:00:00Z");

const users = [
  { role: "admin" as const, is_active: true, created_at: "2026-01-10T00:00:00Z", last_sign_in_at: "2026-11-28T03:00:00Z" },
  { role: "official" as const, is_active: true, created_at: "2026-11-25T00:00:00Z", last_sign_in_at: null },
  // Created 23:30 UTC on the 26th = the 27th in Manila.
  { role: "resident" as const, is_active: true, created_at: "2026-11-26T23:30:00Z", last_sign_in_at: "2026-11-27T01:00:00Z" },
  { role: "resident" as const, is_active: false, created_at: "2026-03-01T00:00:00Z", last_sign_in_at: "2026-05-01T00:00:00Z" },
];

describe("rangeStartKey", () => {
  it("counts the day ranges back from today, inclusive", () => {
    expect(rangeStartKey("2026-11-29", 7)).toBe("2026-11-23");
    expect(rangeStartKey("2026-11-29", 30)).toBe("2026-10-31");
  });

  it("starts 12 months at the first of the month 11 months back", () => {
    expect(rangeStartKey("2026-11-29", 365)).toBe("2025-12-01");
  });
});

describe("classifyAuditEvent", () => {
  it("separates role updates and status changes when previous values were recorded", () => {
    expect(classifyAuditEvent({ action: "user.update", details: { role: "admin", previous_role: "official", is_active: true, previous_is_active: true } })).toBe("role_change");
    expect(classifyAuditEvent({ action: "user.update", details: { role: "official", previous_role: "official", is_active: false, previous_is_active: true } })).toBe("status_change");
    expect(classifyAuditEvent({ action: "user.update", details: { role: "official", previous_role: "official", is_active: true, previous_is_active: true } })).toBe("account_update");
  });

  it("treats older update rows without previous values as general edits", () => {
    expect(classifyAuditEvent({ action: "user.update", details: { role: "admin", is_active: true } })).toBe("account_update");
  });
});

describe("computeSystemAnalytics", () => {
  const auditEvents = [
    { action: "user.create", details: {}, created_at: "2026-11-25T00:00:00Z" },
    { action: "user.update", details: { role: "admin", previous_role: "official", is_active: true, previous_is_active: true }, created_at: "2026-11-28T00:00:00Z" },
    { action: "user.delete", details: {}, created_at: "2026-10-01T00:00:00Z" },
  ];
  const result = computeSystemAnalytics({ users, auditEvents, announcementsPublished: 2, health: [], days: 7, now });

  it("computes the KPI cards for the range", () => {
    expect(result.kpis).toEqual({ activeUsers: 2, newAccounts: 2, totalUsers: 4, activatedUsers: 3, activationRate: 0.75, auditEvents: 2 });
  });

  it("buckets signups and sign-ins by Manila day, with every day present", () => {
    expect(result.activity).toHaveLength(7);
    expect(result.activity.find((day) => day.key === "2026-11-27")).toEqual({ key: "2026-11-27", signups: 1, active: 1 });
    expect(result.activity.find((day) => day.key === "2026-11-28")).toEqual({ key: "2026-11-28", signups: 0, active: 1 });
  });

  it("breaks down roles, status and audit events", () => {
    expect(result.distribution).toEqual({ total: 4, roles: { resident: 2, official: 1, admin: 1 }, status: { active: 3, disabled: 1 } });
    expect(result.audit.map((row) => [row.category, row.count])).toEqual([["account_created", 1], ["role_change", 1]]);
  });

  it("uses 12 monthly buckets for the 12-month range", () => {
    const yearly = computeSystemAnalytics({ users, auditEvents, announcementsPublished: 0, health: [], days: 365, now });
    expect(yearly.bucket).toBe("month");
    expect(yearly.activity.map((month) => month.key)).toHaveLength(12);
    expect(yearly.activity.at(-1)).toEqual({ key: "2026-11", signups: 2, active: 2 });
    expect(yearly.kpis.auditEvents).toBe(3);
  });
});
