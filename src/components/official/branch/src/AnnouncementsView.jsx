import './Official.css';
import LoadingIndicator from './LoadingIndicator';

function formatCreatedAt(announcement) {
  const createdAt = announcement.created_at ?? announcement.createdAt;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(createdAt));
}

const roleLabels = { admin: 'Admin', official: 'Official' };

export default function AnnouncementsView({ announcements, loading, error, onRetry, onAnnounce, onEdit, onDelete, busyAnnouncementId, actionError, canManage }) {
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Community announcements</h2><p className="muted">Posts are shared with everyone using this dashboard.</p></div>
        {canManage && onAnnounce && <button type="button" className="btn btn-maroon" onClick={onAnnounce}>+ Announce</button>}
      </div>
      {canManage && <p className="muted">You can edit or delete the announcements you posted.</p>}
      {loading && <LoadingIndicator message="Loading announcements…" />}
      {error && <div className="error-row"><p className="form-error" role="alert">{error}</p>{onRetry && <button type="button" className="btn btn-outline" onClick={onRetry} disabled={loading}>Retry</button>}</div>}
      {actionError && <p className="form-error" role="alert">{actionError}</p>}
      {!loading && !error && announcements.length === 0 && <p className="empty">No announcements have been posted yet.</p>}
      <div className="stack">
        {announcements.map((announcement) => {
          const busy = busyAnnouncementId === announcement.id;
          const role = roleLabels[announcement.author_role];
          return (
            <article key={announcement.id} className="list-item announcement-item">
              <div className="announcement-heading">
                <strong>{announcement.title}</strong>
                {announcement.can_manage && <div className="announcement-actions">
                  <button type="button" className="link-btn" onClick={() => onEdit(announcement)} disabled={busy}>Edit</button>
                  <button type="button" className="link-btn danger" onClick={() => onDelete(announcement)} disabled={busy}>Delete</button>
                </div>}
              </div>
              <p>{announcement.body}</p>
              <small>Posted by {announcement.author}{role ? ` · ${role}` : ''} · {formatCreatedAt(announcement)}</small>
            </article>
          );
        })}
      </div>
    </section>
  );
}
