"use client";

import { useEffect, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, BadgeCheck, CircleAlert, CircleCheck, PieChart, RefreshCw, ScrollText, Server, Table2, UserPlus, Users } from "lucide-react";
import { errorMessage, fetchJson } from "@/lib/fetch-json";
import { SYSTEM_ANALYTICS_RANGES, type SystemAnalytics, type SystemAnalyticsRange } from "@/lib/admin/system-analytics";
import { LoadingButton } from "@/components/ui/loading-button";

const rangeLabel = (days: SystemAnalyticsRange) => (days === 365 ? "12 months" : `${days} days`);
const percent = (part: number, total: number) => (total ? `${Math.round((part / total) * 100)}%` : "0%");

function bucketLabel(key: string, long = false) {
  if (key.length === 7) {
    return new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: long ? "long" : "short", year: long ? "numeric" : "2-digit", timeZone: "UTC" });
  }
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", day: "numeric", ...(long ? { weekday: "short", year: "numeric" } : {}), timeZone: "UTC" });
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function timeAgo(iso: string) {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

type TooltipEntry = { dataKey?: unknown; value?: unknown };
function ActivityTooltip({ active, payload, label }: { active?: boolean; payload?: readonly TooltipEntry[]; label?: unknown }) {
  if (!active || !payload?.length || typeof label !== "string") return null;
  const value = (key: string) => Number(payload.find((entry) => entry.dataKey === key)?.value ?? 0);
  return <div className="growth-tooltip">
    <div className="growth-tooltip-date">{bucketLabel(label, true)}</div>
    <div className="growth-tooltip-row"><span className="growth-swatch sys-swatch-signups" aria-hidden="true" /><span>New accounts</span><strong>{value("signups")}</strong></div>
    <div className="growth-tooltip-row"><span className="growth-swatch sys-swatch-active" aria-hidden="true" /><span>Active sign-ins</span><strong>{value("active")}</strong></div>
  </div>;
}

function BarList({ rows, total, label }: { rows: { key: string; label: string; count: number }[]; total: number; label: string }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return <ul className="analytics-bars sys-bars" aria-label={label}>
    {rows.map((row) => <li key={row.key}>
      <span className="analytics-bar-label">{row.label}</span>
      <span className="analytics-bar-track"><span className="analytics-bar" style={{ width: `${(row.count / max) * 100}%` }} /></span>
      <span className="analytics-bar-value">{row.count.toLocaleString()}<small>{percent(row.count, total)}</small></span>
    </li>)}
  </ul>;
}

/** Adoption, account and platform-health metrics for administrators. No incident data. */
export function SystemAnalyticsPanel() {
  const [days, setDays] = useState<SystemAnalyticsRange>(30);
  const [data, setData] = useState<SystemAnalytics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    let active = true;
    fetchJson<{ analytics: SystemAnalytics }>(`/api/admin/analytics?days=${days}`)
      .then((body) => { if (active) { setData(body.analytics); setError(""); } })
      .catch((cause) => { if (active) setError(errorMessage(cause, "System analytics could not be loaded.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [days, reload]);

  function changeRange(next: SystemAnalyticsRange) {
    if (next === days) return;
    setLoading(true);
    setDays(next);
  }

  const period = data ? `last ${rangeLabel(data.rangeDays)}` : "";
  const auditTotal = data?.audit.reduce((sum, row) => sum + row.count, 0) ?? 0;

  return <div className="analytics system-analytics">
    <div className="analytics-toolbar" role="group" aria-label="Date range">
      {SYSTEM_ANALYTICS_RANGES.map((range) => <button key={range} type="button" className={`analytics-range ${days === range ? "active" : ""}`} aria-pressed={days === range} onClick={() => changeRange(range)} disabled={loading && days === range}>
        {rangeLabel(range)}
      </button>)}
      <LoadingButton type="button" className="button secondary analytics-refresh" loading={loading} loadingText="Loading…" onClick={() => { setLoading(true); setReload((value) => value + 1); }}>
        <RefreshCw size={14} aria-hidden="true" />Refresh
      </LoadingButton>
    </div>

    {error && <div className="inline-error" role="alert">{error}</div>}
    {!data && loading && !error && <div className="analytics-grid"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>}

    {data && <>
      <div className="analytics-tiles">
        <div className="stat-tile"><span><Users size={15} aria-hidden="true" />Active users</span><strong>{data.kpis.activeUsers.toLocaleString()}</strong><small>signed in during the {period}</small></div>
        <div className="stat-tile"><span><UserPlus size={15} aria-hidden="true" />New accounts</span><strong>{data.kpis.newAccounts.toLocaleString()}</strong><small>{data.kpis.totalUsers.toLocaleString()} accounts in total</small></div>
        <div className="stat-tile"><span><BadgeCheck size={15} aria-hidden="true" />Activation rate</span><strong>{data.kpis.activationRate === null ? "—" : `${Math.round(data.kpis.activationRate * 100)}%`}</strong><small>{data.kpis.activatedUsers.toLocaleString()} of {data.kpis.totalUsers.toLocaleString()} have ever signed in</small></div>
        <div className="stat-tile"><span><ScrollText size={15} aria-hidden="true" />Audit events</span><strong>{data.kpis.auditEvents.toLocaleString()}</strong><small>admin actions logged, {period}</small></div>
      </div>

      <section className="panel analytics-card sys-activity" aria-labelledby="sys-activity">
        <div className="analytics-card-head">
          <h2 id="sys-activity" className="section-title"><Activity size={15} aria-hidden="true" />Signups &amp; login activity</h2>
          <button type="button" className="link-button" onClick={() => setShowTable((value) => !value)} aria-pressed={showTable}><Table2 size={13} aria-hidden="true" />{showTable ? "Show chart" : "Show table"}</button>
        </div>
        <div className="sys-legend" aria-hidden={showTable}>
          <span><span className="growth-swatch sys-swatch-signups" />New accounts</span>
          <span><span className="growth-swatch sys-swatch-active" />Active sign-ins</span>
          <span className="sys-legend-note">{data.bucket === "month" ? "per month" : "per day"}</span>
        </div>
        {showTable
          ? <div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th scope="col">{data.bucket === "month" ? "Month" : "Date"}</th><th scope="col">New accounts</th><th scope="col">Active sign-ins</th></tr></thead>
            <tbody>{data.activity.slice().reverse().map((row) => <tr key={row.key}><td>{bucketLabel(row.key)}</td><td>{row.signups}</td><td>{row.active}</td></tr>)}</tbody></table></div>
          : <div className="sys-plot" role="img" aria-label={`New accounts and active sign-ins ${data.bucket === "month" ? "per month" : "per day"}, ${period}. ${data.kpis.newAccounts} new accounts and ${data.kpis.activeUsers} active users in total.`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.activity} margin={{ top: 8, right: 6, bottom: 0, left: 0 }} barCategoryGap={data.activity.length > 40 ? 1 : "20%"}>
                <CartesianGrid vertical={false} className="growth-grid" />
                <XAxis dataKey="key" tickFormatter={(key: string) => bucketLabel(key)} axisLine={false} tickLine={false} minTickGap={24} tickMargin={8} className="growth-axis" />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={30} tickMargin={4} className="growth-axis" />
                <Tooltip cursor={{ className: "sys-cursor" }} isAnimationActive={false}
                  content={(props) => <ActivityTooltip active={props.active} payload={props.payload as readonly TooltipEntry[] | undefined} label={props.label} />} />
                <Bar dataKey="signups" name="New accounts" className="sys-bar-signups" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Line dataKey="active" name="Active sign-ins" type="monotone" className="sys-line-active" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, className: "sys-dot-active" }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>}
        <p className="field-hint">Active sign-ins count each user once, on the day of their most recent sign-in. Supabase keeps only the latest sign-in per account.</p>
      </section>

      <div className="analytics-grid">
        <section className="panel analytics-card" aria-labelledby="sys-distribution">
          <div className="analytics-card-head"><h2 id="sys-distribution" className="section-title"><PieChart size={15} aria-hidden="true" />Users by role &amp; status</h2><span className="section-note">{data.distribution.total.toLocaleString()} accounts</span></div>
          <BarList label="Accounts by role" total={data.distribution.total} rows={[
            { key: "resident", label: "Residents", count: data.distribution.roles.resident },
            { key: "official", label: "Officials", count: data.distribution.roles.official },
            { key: "admin", label: "Admins", count: data.distribution.roles.admin },
          ]} />
          <div className="sys-divider" />
          <BarList label="Accounts by status" total={data.distribution.total} rows={[
            { key: "active", label: "Active", count: data.distribution.status.active },
            { key: "disabled", label: "Disabled", count: data.distribution.status.disabled },
          ]} />
        </section>

        <section className="panel analytics-card" aria-labelledby="sys-audit">
          <div className="analytics-card-head"><h2 id="sys-audit" className="section-title"><ScrollText size={15} aria-hidden="true" />Audit log activity</h2><span className="section-note">{period}</span></div>
          {data.audit.length === 0
            ? <p className="empty-text">No admin actions were logged in this period.</p>
            : <BarList label="Audit events by type" total={auditTotal} rows={data.audit.map((row) => ({ key: row.category, label: row.label, count: row.count }))} />}
          <div className="sys-divider" />
          <div className="sys-stat-row"><span>Announcements published</span><strong>{data.announcementsPublished.toLocaleString()}</strong></div>
          <p className="field-hint">Announcements come from the announcements table, not the audit log. Account edits logged before role and status tracking was added appear as &ldquo;Other account edits&rdquo;.</p>
        </section>
      </div>

      <section className="panel analytics-card" aria-labelledby="sys-health">
        <div className="analytics-card-head"><h2 id="sys-health" className="section-title"><Server size={15} aria-hidden="true" />System &amp; platform status</h2>
          <span className={`sys-health-summary ${data.health.every((check) => check.ok) ? "ok" : "warn"}`}>
            {data.health.every((check) => check.ok) ? <><CircleCheck size={13} aria-hidden="true" />All services reachable</> : <><CircleAlert size={13} aria-hidden="true" />Some checks failed</>}
          </span>
        </div>
        <ul className="sys-health">
          {data.health.map((check) => <li key={check.key}>
            <span className={`sys-health-state ${check.ok ? "ok" : "warn"}`}>{check.ok ? <CircleCheck size={14} aria-label="OK" /> : <CircleAlert size={14} aria-label="Unavailable" />}</span>
            <span className="sys-health-label">{check.label}{check.lastAt && <small>Last event {timeAgo(check.lastAt)}</small>}</span>
            <strong>{check.value}</strong>
          </li>)}
        </ul>
        <p className="field-hint">Record counts only. Report, message and notification contents are never loaded here.</p>
      </section>
    </>}
  </div>;
}
