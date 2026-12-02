import { useMemo, useState } from 'react';
import './Official.css';
import LoadingIndicator from './LoadingIndicator';

const dateFormat = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' });
const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
};
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '?';
const isRecent = (value, now) => now - new Date(value).getTime() < 7 * 86_400_000;

/**
 * Live list of resident accounts (profiles with role "resident"). Shows only public
 * account details; email addresses and phone numbers are not loaded.
 */
export default function ResidentsView({ residents, reports = [], loading, error, onRetry, onMessage, onOpenReport }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [selectedResidentId, setSelectedResidentId] = useState('');
  // "New this week" is measured from when the view opened.
  const [now] = useState(() => Date.now());

  // Reports filed by each resident, from the reports the dashboard already loaded.
  const reportsByResident = useMemo(() => {
    const map = new Map();
    for (const report of reports) {
      if (!report.reporterId) continue;
      map.set(report.reporterId, [...(map.get(report.reporterId) ?? []), report]);
    }
    return map;
  }, [reports]);

  const filteredResidents = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return residents.filter((resident) => (!search || resident.name.toLocaleLowerCase().includes(search))
      && (status === 'all' || (status === 'active' ? resident.isActive : !resident.isActive)));
  }, [query, status, residents]);
  const activeCount = residents.filter((resident) => resident.isActive).length;
  const newThisWeek = residents.filter((resident) => isRecent(resident.createdAt, now)).length;
  const selectedResident = residents.find((resident) => resident.id === selectedResidentId);
  const selectedReports = selectedResident ? reportsByResident.get(selectedResident.id) ?? [] : [];

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Registered residents</h2>
            <p className="muted">
              <span className="live-dot" aria-hidden="true" /> Live · {residents.length} registered · {activeCount} active{newThisWeek ? ` · ${newThisWeek} new this week` : ''}
            </p>
          </div>
        </div>
        <div className="resident-filters">
          <label className="search-field">Search by name<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search residents" /></label>
          <label>Status
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="all">All accounts</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
        </div>
        {loading && <LoadingIndicator message="Loading registered residents…" />}
        {error && <div className="error-row"><p className="form-error" role="alert">{error}</p>{onRetry && <button type="button" className="btn btn-outline" onClick={onRetry} disabled={loading}>Retry</button>}</div>}
        {!loading && !error && (
          <div className="resident-list">
            {filteredResidents.length === 0
              ? <p className="empty">{residents.length ? 'No residents match these filters.' : 'No residents have registered yet.'}</p>
              : filteredResidents.map((resident) => {
                const count = reportsByResident.get(resident.id)?.length ?? 0;
                return (
                  <button type="button" key={resident.id} className={`resident-row ${selectedResidentId === resident.id ? 'selected' : ''}`} aria-pressed={selectedResidentId === resident.id} onClick={() => setSelectedResidentId(resident.id)}>
                    <span className="resident-avatar" aria-hidden="true">{resident.avatarUrl ? <img src={resident.avatarUrl} alt="" /> : initials(resident.name)}</span>
                    <span>
                      <strong>{resident.name}{isRecent(resident.createdAt, now) && <span className="resident-new">New</span>}</strong>
                      <small>Joined {formatDate(resident.createdAt)} · {count} report{count === 1 ? '' : 's'}</small>
                    </span>
                    {!resident.isActive && <span className="resident-status disabled">Disabled</span>}
                  </button>
                );
              })}
          </div>
        )}
      </section>

      {selectedResident && (
        <section className="card resident-detail" aria-label={`${selectedResident.name} details`}>
          <div className="card-head">
            <div className="resident-detail-title">
              <span className="resident-avatar resident-avatar-large" aria-hidden="true">{selectedResident.avatarUrl ? <img src={selectedResident.avatarUrl} alt="" /> : initials(selectedResident.name)}</span>
              <div>
                <h2>{selectedResident.name}</h2>
                <p className="muted">Joined {formatDate(selectedResident.createdAt)} · {selectedResident.isActive ? 'Active account' : 'Disabled account'}</p>
              </div>
            </div>
            {onMessage && selectedResident.isActive && <button type="button" className="btn btn-maroon" onClick={() => onMessage(selectedResident)}>Message resident</button>}
          </div>
          <h3>Reports filed ({selectedReports.length})</h3>
          {selectedReports.length === 0
            ? <p className="muted">This resident hasn&apos;t filed any reports.</p>
            : <ul className="resident-reports">
              {selectedReports.slice(0, 8).map((report) => (
                <li key={report.incidentId ?? report.id}>
                  <span><strong>{report.type}</strong><small>{report.id} · {report.time}</small></span>
                  <span className={`status-pill status-${report.status.toLowerCase().replaceAll(' ', '-')}`}>{report.status}</span>
                  {onOpenReport && report.incidentId && <button type="button" className="link-btn" onClick={() => onOpenReport(report.incidentId)}>Open</button>}
                </li>
              ))}
            </ul>}
        </section>
      )}
    </>
  );
}
