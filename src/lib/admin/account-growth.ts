import type { AccountGrowth } from "@/types/user";

export type GrowthRange = "7d" | "30d" | "all";

export type GrowthPoint = { date: string; resident: number; official: number; admin: number };

const DAY_MS = 86_400_000;

function toTime(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

function toKey(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * Cumulative account totals for every day in the range, ending today.
 * Days without signups carry the previous total forward so lines stay continuous,
 * and 7D/30D windows start from everything created before the window.
 */
export function buildGrowthSeries({ today, days }: AccountGrowth, range: GrowthRange): GrowthPoint[] {
  const end = toTime(today);
  const earliest = days.length ? Math.min(toTime(days[0].date), end) : end;
  const span = range === "7d" ? 7 : range === "30d" ? 30 : null;
  // "All" starts at the first signup but always shows at least a week so the chart has width.
  const start = span ? end - (span - 1) * DAY_MS : Math.min(earliest, end - 6 * DAY_MS);

  const running = { resident: 0, official: 0, admin: 0 };
  const newByDay = new Map<string, (typeof days)[number]>();
  for (const day of days) {
    if (toTime(day.date) < start) {
      running.resident += day.resident;
      running.official += day.official;
      running.admin += day.admin;
    } else {
      newByDay.set(day.date, day);
    }
  }

  const points: GrowthPoint[] = [];
  for (let time = start; time <= end; time += DAY_MS) {
    const date = toKey(time);
    const added = newByDay.get(date);
    if (added) {
      running.resident += added.resident;
      running.official += added.official;
      running.admin += added.admin;
    }
    points.push({ date, ...running });
  }
  return points;
}
