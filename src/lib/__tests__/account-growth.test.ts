import { describe, expect, it } from "vitest";
import { buildGrowthSeries } from "@/lib/admin/account-growth";

const growth = {
  today: "2026-11-28",
  days: [
    { date: "2026-10-01", admin: 1, official: 0, resident: 0 },
    { date: "2026-11-23", admin: 0, official: 1, resident: 2 },
    { date: "2026-11-26", admin: 0, official: 0, resident: 3 },
  ],
};

describe("buildGrowthSeries", () => {
  it("returns one point per day in a 7-day window, ending today", () => {
    const points = buildGrowthSeries(growth, "7d");
    expect(points).toHaveLength(7);
    expect(points[0].date).toBe("2026-11-22");
    expect(points.at(-1)?.date).toBe("2026-11-28");
  });

  it("starts the window from accounts created before it and carries totals across empty days", () => {
    const points = buildGrowthSeries(growth, "7d");
    expect(points[0]).toEqual({ date: "2026-11-22", admin: 1, official: 0, resident: 0 });
    expect(points[1]).toEqual({ date: "2026-11-23", admin: 1, official: 1, resident: 2 });
    expect(points[2]).toEqual({ date: "2026-11-24", admin: 1, official: 1, resident: 2 });
    expect(points.at(-1)).toEqual({ date: "2026-11-28", admin: 1, official: 1, resident: 5 });
  });

  it("starts the All range at the first signup", () => {
    const points = buildGrowthSeries(growth, "all");
    expect(points[0]).toEqual({ date: "2026-10-01", admin: 1, official: 0, resident: 0 });
    expect(points).toHaveLength(59);
  });

  it("shows a flat zero week when there are no accounts", () => {
    const points = buildGrowthSeries({ today: "2026-11-28", days: [] }, "all");
    expect(points).toHaveLength(7);
    expect(points.every((point) => point.resident + point.official + point.admin === 0)).toBe(true);
  });
});
