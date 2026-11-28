import { useEffect, useMemo, useRef, useState } from 'react';
import './Official.css';
import LoadingIndicator from './LoadingIndicator';
import { supabase } from './supabaseClient';
import { IncidentMedia } from '@/components/incident-media';
import { ReportMessages } from '@/components/messages/report-messages';

const reportTypes = ['Medical', 'Fire', 'Flooding', 'Crime', 'Accident', 'Electrical Hazard', 'Garbage Collection', 'Road Damage', 'Water Problems', 'Other'];
const reportStatuses = ['Pending', 'Assigned', 'In progress', 'Monitoring', 'Resolved', 'Closed'];
const reportSeverities = ['Low', 'Medium', 'High'];

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function ReportsView({ reports, loading, error, onRetry, onMarkDone, userId, focusIncidentId = null, initialType = null, onMessageResident }) {
  const [query, setQuery] = useState('');
  // Starts filtered when opened from a category in Analytics.
  const [type, setType] = useState(initialType && reportTypes.includes(initialType) ? initialType : 'All categories');
  const [status, setStatus] = useState('All statuses');
  const [severity, setSeverity] = useState('All severities');
  const [busyReportId, setBusyReportId] = useState('');
  const [actionError, setActionError] = useState('');

  // Always points to the latest refetch function, so the subscription is created only once
  const reloadRef = useRef(onRetry);
  useEffect(() => {
    reloadRef.current = onRetry;
  }, [onRetry]);

  // Realtime: refetch whenever a report or its history changes
  useEffect(() => {
    const channel = supabase
      .channel('official-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'incidents' }, () => reloadRef.current?.())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Arriving from an incident card in Messages: open that report and scroll to it.
  const focusRef = useRef(null);
  const focusReady = Boolean(focusIncidentId) && reports.some((report) => report.incidentId === focusIncidentId);
  useEffect(() => {
    if (!focusReady || !focusRef.current) return;
    focusRef.current.open = true;
    focusRef.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [focusReady]);

  const markDone = async (report) => {
    if (!onMarkDone) return;
    setBusyReportId(report.id);
    setActionError('');
    try {
      await onMarkDone({ reportId: report.id, note: '' });
    } catch (err) {
      console.error('Unable to mark the report as done.', err);
      const message = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setActionError(`The report could not be marked as done: ${message}`);
    } finally {
      setBusyReportId('');
    }
  };

  const filteredReports = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return reports.filter((report) => {
      const searchable = [report.id, report.type, report.severity, report.status, report.location, report.description, report.author]
        .filter(Boolean).join(' ').toLocaleLowerCase();
      return (!normalizedQuery || searchable.includes(normalizedQuery))
        && (type === 'All categories' || report.type === type)
        && (status === 'All statuses' || report.status === status)
        && (severity === 'All severities' || report.severity === severity);
    });
  }, [reports, query, type, status, severity]);

  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Incident reports</h2><p className="muted">Review submitted incidents and their response history.</p></div>
        <span className="report-count">{filteredReports.length} shown</span>
      </div>
      <div className="report-filters" role="search">
        <label className="search-field">Search reports
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Code, location, or details" />
        </label>
        <label>Category<select value={type} onChange={(event) => setType(event.target.value)}><option>All categories</option>{reportTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option>All statuses</option>{reportStatuses.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Severity<select value={severity} onChange={(event) => setSeverity(event.target.value)}><option>All severities</option>{reportSeverities.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {loading && <LoadingIndicator message="Loading incident reports…" />}
      {error && <div className="error-row"><p className="form-error" role="alert">{error}</p><button type="button" className="btn btn-outline" onClick={onRetry} disabled={loading}>Retry</button></div>}
      {actionError && <p className="form-error" role="alert">{actionError}</p>}
      {!loading && !error && filteredReports.length === 0 && <p className="empty">{reports.length ? 'No reports match these filters.' : 'No incident reports have been submitted yet.'}</p>}
      <div className="stack">
        {!error && filteredReports.map((report) => (
          <details key={report.databaseId ?? report.id} ref={report.incidentId === focusIncidentId ? focusRef : undefined} className="list-item report-record">
            <summary>
              <span><strong>{report.description || report.type}</strong><small>{report.type} · {report.location}</small></span>
              <span className={`status-pill status-${report.status.toLowerCase().replaceAll(' ', '-')}`}>{report.status}</span>
              {report.severity && <span className={`severity-label severity-${report.severity.toLowerCase()}`}>{report.severity}</span>}
            </summary>
            <p>{report.description}</p>
            <small>Reported by {report.author || 'Resident'} · {formatDate(report.created_at)}</small>
            {report.media_path || report.media_paths?.length
              ? <IncidentMedia incident={report} staffIncidentId={report.incidentId} />
              : <p className="muted">No photo or video was attached to this report.</p>}
            {onMarkDone && !['Resolved', 'Closed'].includes(report.status) && (
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-maroon"
                  disabled={busyReportId === report.id}
                  onClick={() => markDone(report)}
                >
                  {busyReportId === report.id ? <LoadingIndicator message="Saving…" compact /> : 'Mark as done'}
                </button>
              </div>
            )}
            {onMessageResident && report.incidentId && (
              <div className="modal-actions report-dm-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={!report.reporterId}
                  title={report.reporterId ? undefined : 'This report has no resident account attached.'}
                  onClick={() => onMessageResident(report)}
                >
                  Message resident
                </button>
              </div>
            )}
            {userId && report.incidentId && (
              <details className="report-thread">
                <summary>Messages with the resident</summary>
                <ReportMessages incidentId={report.incidentId} viewerId={userId} viewer="staff" />
              </details>
            )}
            <h3>History</h3>
            {report.dispatchHistory?.length ? (
              <ol className="report-history">
                {report.dispatchHistory.map((event) => (
                  <li key={event.id}>
                    <strong>{event.eventType === 'dispatched' ? `${event.responseType} response assigned` : `Status: ${event.newStatus || 'Submitted'}`}</strong>
                    {event.note && <p>{event.note}</p>}
                    <small>{formatDate(event.createdAt)}</small>
                  </li>
                ))}
              </ol>
            ) : <p className="muted">No history is available for this report.</p>}
          </details>
        ))}
      </div>
    </section>
  );
}
