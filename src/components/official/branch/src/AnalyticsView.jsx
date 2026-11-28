import './Official.css';
import { ReportAnalyticsPanel } from '@/components/analytics/report-analytics';

/** `onSelectType` receives the raw incident type (e.g. "flood") of a clicked category. */
export default function AnalyticsView({ onSelectType }) {
  return (
    <section className="card">
      <div className="card-head"><div><h2>Report analytics</h2><p className="muted">Incident types, response times and hotspots.</p></div></div>
      <ReportAnalyticsPanel compact onSelectType={onSelectType} />
    </section>
  );
}
