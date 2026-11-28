import type { Metadata } from "next";
import { SystemAnalyticsPanel } from "@/components/admin/system-analytics";

export const metadata: Metadata = { title: "System analytics" };

// Incident report analytics live on the official dashboard; this page covers
// accounts, adoption and platform health only.
export default function AdminAnalyticsPage() {
  return <>
    <div className="topline"><div className="breadcrumb"><strong>Analytics</strong></div></div>
    <div className="page-heading"><div><div className="eyebrow">SYSTEM ADMINISTRATION</div><h1>System analytics</h1><p className="subtitle">User adoption, account activity and platform health.</p></div></div>
    <SystemAnalyticsPanel />
  </>;
}
