"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, ChevronRight, Clock3, FileWarning, MapPin, RefreshCw, Table2 } from "lucide-react";
import { errorMessage, fetchJson } from "@/lib/fetch-json";
import { formatDuration, type ReportAnalytics } from "@/lib/analytics";
import { LoadingButton } from "@/components/ui/loading-button";

const typeNames: Record<string, string> = {
  fire: "Fire", medical: "Medical", flood: "Flood", crime: "Crime", accident: "Accident", other: "Other",
  electrical_hazard: "Electrical hazard", garbage_collection: "Garbage", road_damage: "Road damage", water_problems: "Water problem",
};
const statusNames: Record<string, string> = { pending: "Pending", responding: "Responding", resolved: "Resolved" };
const ranges = [7, 30, 90, 365] as const;
const typeName = (type: string) => typeNames[type] ?? type;
const percent = (part: number, total: number) => (total ? `${Math.round((part / total) * 100)}%` : "0%");
const duration = (minutes: number | null) => (minutes == null ? "—" : formatDuration(minutes));

function shortDate(date: string) {
  return new Date(`${date}T00:00:00+08:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
}
function longDate(date: string) {
  return new Date(`${date}T00:00:00+08:00`).toLocaleDateString("en-PH", { weekday: "short", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
}

type TooltipEntry = { value?: unknown };
function DayTooltip({ active, payload, label }: { active?: boolean; payload?: readonly TooltipEntry[]; label?: unknown }) {
  if (!active || !payload?.length || typeof label !== "string") return null;
  const count = Number(payload[0]?.value ?? 0);
  return <div className="ra-tooltip"><span>{longDate(label)}</span><strong>{count} report{count === 1 ? "" : "s"}</strong></div>;
}

/**
 * Counts, response times and hotspots for barangay staff. `onSelectType` makes the
 * "Reports by type" rows open the incident list filtered to that type.
 */
export function ReportAnalyticsPanel({ compact = false, onSelectType }: { compact?: boolean; onSelectType?: (type: string) => void }) {
  const [days, setDays] = useState<(typeof ranges)[number]>(30);
  const [data, setData] = useState<ReportAnalytics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    let active = true;
    fetchJson<{ analytics: ReportAnalytics }>(`/api/official/analytics?days=${days}`)
      .then((body) => { if (active) { setData(body.analytics); setError(""); } })
      .catch((cause) => { if (active) setError(errorMessage(cause, "Report analytics could not be loaded.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [days, reload]);

  function changeRange(next: (typeof ranges)[number]) {
    if (next === days) return;
    setLoading(true);
    setDays(next);
  }

  const maxType = Math.max(1, ...(data?.byType.map((item) => item.count) ?? [1]));
  const period = data ? (data.rangeDays === 365 ? "last 12 months" : `last ${data.rangeDays} days`) : "";

  return <div className={`analytics report-analytics ${compact ? "compact" : ""}`}>
    <div className="analytics-toolbar" role="group" aria-label="Date range">
      {ranges.map((range) => <button key={range} type="button" className={`analytics-range ${days === range ? "active" : ""}`} aria-pressed={days === range} onClick={() => changeRange(range)} disabled={loading && days === range}>
        {range === 365 ? "12 months" : `${range} days`}
      </button>)}
      <LoadingButton type="button" className="button secondary analytics-refresh" loading={loading} loadingText="Loading…" onClick={() => { setLoading(true); setReload((value) => value + 1); }}>
        <RefreshCw size={14} aria-hidden="true" />Refresh
      </LoadingButton>
    </div>

    {error && <div className="inline-error" role="alert">{error}</div>}
    {!data && loading && !error && <div className="analytics-grid"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>}

    {data && <>
      <div className="analytics-tiles">
        <div className="stat-tile"><span><FileWarning size={15} aria-hidden="true" />Reports</span><strong>{data.total.toLocaleString()}</strong><small>{period}</small></div>
        <div className="stat-tile"><span><FileWarning size={15} aria-hidden="true" />Still open</span><strong>{data.open.toLocaleString()}</strong><small>{data.resolved.toLocaleString()} resolved</small></div>
        <div className="stat-tile"><span><Clock3 size={15} aria-hidden="true" />Median time to respond</span><strong>{duration(data.response.medianFirstResponseMinutes)}</strong>
          <small>{data.response.respondedCount ? `From ${data.response.respondedCount} responded report${data.response.respondedCount === 1 ? "" : "s"}` : "No response logs yet"}</small></div>
        <div className="stat-tile"><span><Clock3 size={15} aria-hidden="true" />Median time to resolve</span><strong>{duration(data.response.medianResolveMinutes)}</strong>
          <small>{data.response.resolvedCount ? `From ${data.response.resolvedCount} resolved report${data.response.resolvedCount === 1 ? "" : "s"}` : "Tracks automatically as statuses update"}</small></div>
      </div>

      <div className="analytics-grid">
        <section className="panel analytics-card" aria-labelledby="analytics-daily">
          <div className="analytics-card-head">
            <h2 id="analytics-daily" className="section-title"><BarChart3 size={15} aria-hidden="true" />Reports per day</h2>
            <button type="button" className="link-button" onClick={() => setShowTable((value) => !value)} aria-pressed={showTable}><Table2 size={13} aria-hidden="true" />{showTable ? "Show chart" : "Show table"}</button>
          </div>
          {/* Fixed-height body so switching chart/table never shifts the layout. */}
          <div className="ra-daily-body">
            {showTable
              ? <div className="analytics-table-wrap ra-daily-table"><table className="analytics-table"><thead><tr><th scope="col">Date</th><th scope="col" className="num">Reports</th></tr></thead>
                <tbody>{data.daily.slice().reverse().map((day) => <tr key={day.date}><td>{longDate(day.date)}</td><td className="num">{day.count}</td></tr>)}</tbody></table></div>
              : <div className="ra-daily-chart" role="img" aria-label={`Reports per day, ${period}. ${data.total} in total; busiest day ${Math.max(0, ...data.daily.map((day) => day.count))}.`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.daily} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap={data.daily.length > 60 ? 1 : "18%"}>
                    <CartesianGrid vertical={false} className="ra-grid" />
                    <XAxis dataKey="date" tickFormatter={shortDate} axisLine={false} tickLine={false} minTickGap={24} tickMargin={8} className="ra-axis" />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={28} tickMargin={4} className="ra-axis" />
                    <Tooltip cursor={{ className: "ra-cursor" }} isAnimationActive={false}
                      content={(props) => <DayTooltip active={props.active} payload={props.payload as readonly TooltipEntry[] | undefined} label={props.label} />} />
                    <Bar dataKey="count" name="Reports" className="ra-bar" radius={[4, 4, 0, 0]} maxBarSize={26} minPointSize={0}
                      activeBar={{ style: { fill: "var(--ra-bar-active)" } }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>}
          </div>
        </section>

        <section className="panel analytics-card" aria-labelledby="analytics-types">
          <div className="analytics-card-head"><h2 id="analytics-types" className="section-title"><BarChart3 size={15} aria-hidden="true" />Reports by type</h2>{onSelectType && data.byType.length > 0 && <span className="section-note">Select a type to see its reports</span>}</div>
          {data.byType.length === 0 ? <p className="empty-text">No reports in this period.</p> : <ul className="analytics-bars ra-type-bars">
            {data.byType.map((item) => {
              const content = <>
                <span className="analytics-bar-label">{typeName(item.type)}</span>
                <span className="analytics-bar-track"><span className="analytics-bar" style={{ width: `${(item.count / maxType) * 100}%` }} /></span>
                <span className="analytics-bar-value">{item.count}<small> · {percent(item.count, data.total)}</small></span>
                {onSelectType && <ChevronRight className="ra-row-chevron" size={14} aria-hidden="true" />}
              </>;
              return <li key={item.type}>
                {onSelectType
                  ? <button type="button" className="ra-type-row" onClick={() => onSelectType(item.type)} aria-label={`${typeName(item.type)}: ${item.count} reports, ${percent(item.count, data.total)}. Show these reports.`}>{content}</button>
                  : <div className="ra-type-row">{content}</div>}
              </li>;
            })}
          </ul>}
        </section>

        <section className="panel analytics-card ra-response-card" aria-labelledby="analytics-response">
          <div className="analytics-card-head"><h2 id="analytics-response" className="section-title"><Clock3 size={15} aria-hidden="true" />Response time by type</h2></div>
          {data.response.byType.length === 0
            ? <div className="ra-empty"><Clock3 size={20} aria-hidden="true" /><strong>No response logs yet</strong><span>Times appear here once reports are marked Responding or Resolved.</span></div>
            : <div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th scope="col">Type</th><th scope="col">Median</th><th scope="col">Average</th><th scope="col">To resolve</th><th scope="col" className="num">Responded</th></tr></thead>
              <tbody>{data.response.byType.map((row) => <tr key={row.type}>
                <td>{typeName(row.type)}</td>
                <td>{duration(row.medianFirstResponseMinutes)}</td>
                <td>{duration(row.averageFirstResponseMinutes)}</td>
                <td>{duration(row.medianResolveMinutes)}</td>
                <td className="num">{row.count}</td>
              </tr>)}</tbody></table></div>}
          <ul className="ra-status-row" aria-label="Reports by status">
            {data.byStatus.map((row) => <li key={row.status}><span className={`incident-status ${row.status}`}>{statusNames[row.status]}</span><strong>{row.count.toLocaleString()}</strong></li>)}
          </ul>
        </section>

        <section className="panel analytics-card" aria-labelledby="analytics-hotspots">
          <div className="analytics-card-head"><h2 id="analytics-hotspots" className="section-title"><MapPin size={15} aria-hidden="true" />Hotspots</h2></div>
          <p className="field-hint">Places with two or more GPS reports within about one block (~110 m).{data.withoutGps ? ` ${data.withoutGps} report(s) had no GPS and aren't counted.` : ""}</p>
          {data.hotspots.length === 0
            ? <div className="ra-empty"><MapPin size={20} aria-hidden="true" /><strong>No repeated locations in this period</strong><span>Places with two or more nearby reports will appear here.</span></div>
            : <div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th scope="col">Location</th><th scope="col" className="num">Reports</th><th scope="col">Types</th><th scope="col"><span className="sr-only">Map</span></th></tr></thead>
              <tbody>{data.hotspots.map((spot) => <tr key={`${spot.lat},${spot.lng}`}><td>{spot.label}</td><td className="num">{spot.count}</td><td>{spot.types.map(typeName).join(", ")}</td>
                <td><a href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`} target="_blank" rel="noreferrer">Map</a></td></tr>)}</tbody></table></div>}
        </section>
      </div>
    </>}
  </div>;
}
