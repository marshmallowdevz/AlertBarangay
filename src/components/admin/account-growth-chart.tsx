"use client";

import { useId, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { buildGrowthSeries, type GrowthPoint, type GrowthRange } from "@/lib/admin/account-growth";
import type { AccountGrowth } from "@/types/user";

type SeriesKey = "resident" | "official" | "admin";

// Fixed order = fixed color slot; hiding a series never repaints the others.
const series: { key: SeriesKey; label: string }[] = [
  { key: "resident", label: "Residents" },
  { key: "official", label: "Officials" },
  { key: "admin", label: "Admins" },
];

const ranges: { key: GrowthRange; label: string; title: string }[] = [
  { key: "7d", label: "7D", title: "Last 7 days" },
  { key: "30d", label: "30D", title: "Last 30 days" },
  { key: "all", label: "All", title: "All time" },
];

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDay = (date: string, format = shortDate) => format.format(new Date(`${date}T00:00:00Z`));

type TooltipEntry = { dataKey?: unknown; value?: unknown };

function GrowthTooltip({ active, payload, label, hidden }: { active?: boolean; payload?: readonly TooltipEntry[]; label?: unknown; hidden: Set<SeriesKey> }) {
  if (!active || !payload?.length || typeof label !== "string") return null;
  const values = new Map(payload.map((entry) => [entry.dataKey, entry.value]));
  return <div className="growth-tooltip">
    <div className="growth-tooltip-date">{formatDay(label, longDate)}</div>
    {series.filter(({ key }) => !hidden.has(key)).map(({ key, label: name }) => <div key={key} className="growth-tooltip-row">
      <span className={`growth-swatch growth-swatch-${key}`} aria-hidden="true" />
      <span>{name}</span>
      <strong>{Number(values.get(key) ?? 0).toLocaleString()}</strong>
    </div>)}
  </div>;
}

export function AccountGrowthChart({ growth }: { growth: AccountGrowth }) {
  const [range, setRange] = useState<GrowthRange>("30d");
  const [hidden, setHidden] = useState<Set<SeriesKey>>(() => new Set());
  const points = useMemo<GrowthPoint[]>(() => buildGrowthSeries(growth, range), [growth, range]);
  const latest = points.at(-1);
  const gradientId = `growth-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const rangeTitle = ranges.find((option) => option.key === range)?.title ?? "";

  const toggle = (key: SeriesKey) => setHidden((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  return <figure className="growth-chart" aria-label={`Cumulative account growth by role, ${rangeTitle.toLowerCase()}`}>
    <div className="growth-toolbar">
      <div className="growth-legend" role="group" aria-label="Show or hide roles">
        {series.map(({ key, label }) => <button
          key={key}
          type="button"
          className={`growth-pill growth-pill-${key}`}
          aria-pressed={!hidden.has(key)}
          onClick={() => toggle(key)}
        >
          <span className={`growth-swatch growth-swatch-${key}`} aria-hidden="true" />
          {label}
          <span className="growth-pill-count">{(latest?.[key] ?? 0).toLocaleString()}</span>
        </button>)}
      </div>
      <div className="growth-range" role="group" aria-label="Timeframe">
        {ranges.map(({ key, label, title }) => <button key={key} type="button" title={title} aria-pressed={range === key} onClick={() => setRange(key)}>{label}</button>)}
      </div>
    </div>

    <div className="growth-plot" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
          <defs>
            {series.map(({ key }) => <linearGradient key={key} id={`${gradientId}-${key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className={`growth-stop-${key}`} stopOpacity={0.26} />
              <stop offset="100%" className={`growth-stop-${key}`} stopOpacity={0} />
            </linearGradient>)}
          </defs>
          <CartesianGrid vertical={false} className="growth-grid" />
          <XAxis
            dataKey="date"
            tickFormatter={(date: string) => formatDay(date)}
            axisLine={false}
            tickLine={false}
            minTickGap={28}
            tickMargin={8}
            className="growth-axis"
          />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={34} tickMargin={4} className="growth-axis" />
          <Tooltip
            cursor={{ className: "growth-cursor" }}
            isAnimationActive={false}
            content={(props) => <GrowthTooltip active={props.active} payload={props.payload as readonly TooltipEntry[] | undefined} label={props.label} hidden={hidden} />}
          />
          {series.map(({ key, label }) => <Area
            key={key}
            type="monotone"
            dataKey={key}
            name={label}
            hide={hidden.has(key)}
            className={`growth-area growth-area-${key}`}
            strokeWidth={2}
            fill={`url(#${gradientId}-${key})`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, className: `growth-dot growth-dot-${key}` }}
            animationDuration={500}
          />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>

    <table className="sr-only">
      <caption>Total accounts by role, {rangeTitle.toLowerCase()}</caption>
      <thead><tr><th scope="col">Date</th>{series.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}</tr></thead>
      <tbody>{points.map((point) => <tr key={point.date}><th scope="row">{formatDay(point.date, longDate)}</th>{series.map(({ key }) => <td key={key}>{point[key]}</td>)}</tr>)}</tbody>
    </table>
  </figure>;
}
