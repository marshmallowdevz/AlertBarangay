import { useEffect, useId, useRef } from "react";
import { Bell, ChevronDown, Megaphone } from "lucide-react";

/**
 * Collapsible "Notifications & Announcements" card on the resident Home screen.
 * Collapsed, it shows one preview item and "View all (n)"; expanded, the list scrolls inside a
 * bounded height so the floating bottom nav never covers it. `scrollRequest` changes when the
 * top-bar bell asks to bring the card into view.
 */
export default function NotificationsCard({
  open, onToggle, scrollRequest, t, fmtDate,
  announcements, announcementsStatus, notifications, unread, onMarkRead, onMarkAllRead,
}) {
  const bodyId = useId();
  const cardRef = useRef(null);
  const total = announcements.length + notifications.length;
  // Preview: an unread report update first, otherwise the newest announcement.
  const unreadUpdate = notifications.find((item) => !item.read);
  const preview = unreadUpdate
    ? { key: `n-${unreadUpdate.id}`, icon: Bell, title: unreadUpdate.title, meta: unreadUpdate.time }
    : announcements[0]
      ? { key: `a-${announcements[0].id}`, icon: Megaphone, title: announcements[0].title, meta: fmtDate(announcements[0].published_at || announcements[0].created_at) }
      : null;

  useEffect(() => {
    if (!scrollRequest) return;
    // Wait a frame so the expanded height is laid out before scrolling.
    const frame = requestAnimationFrame(() => cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [scrollRequest]);

  return (
    <section ref={cardRef} id="resident-notifications" className={`card notif-card ${open ? "open" : ""}`} aria-label={t("Notifications & Announcements")}>
      <button type="button" className="notif-card-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span className="notif-card-icon" aria-hidden="true"><Bell size={18} /></span>
        <span className="notif-card-titles">
          <h2>{t("Notifications & Announcements")}</h2>
          <span className="muted">{t("Barangay announcements and updates on your reports.")}</span>
        </span>
        {unread > 0
          ? <span className="notif-card-badge unread" aria-label={`${unread} ${t("unread")}`}>{unread > 99 ? "99+" : unread}</span>
          : total > 0 && <span className="notif-card-badge" aria-label={`${total} ${t("items")}`}>{total > 99 ? "99+" : total}</span>}
        <ChevronDown className="notif-card-chevron" size={20} aria-hidden="true" />
      </button>

      {!open && preview && (
        <button type="button" className="notif-card-preview" onClick={onToggle} aria-controls={bodyId}>
          <preview.icon size={15} aria-hidden="true" />
          <span><strong>{preview.title}</strong><small>{preview.meta}</small></span>
          <span className="notif-card-viewall">{t("View all")} ({total})</span>
        </button>
      )}

      <div id={bodyId} className="notif-card-body" inert={!open}>
        <div className="notif-card-inner">
          <div className="notif-card-scroll">
            <h3 className="notif-card-section"><Megaphone size={15} aria-hidden="true" /> {t("Announcements")}</h3>
            <div className="stack announcement-stack">
              {announcementsStatus === null && announcements.length === 0 && <p className="empty">{t("Loading announcements…")}</p>}
              {announcementsStatus === "error" && announcements.length === 0 && <p className="empty">{t("Announcements couldn't be loaded. Check your connection and try again.")}</p>}
              {announcementsStatus === "ready" && announcements.length === 0 && <p className="empty">{t("No announcements from the barangay yet.")}</p>}
              {announcements.map((item) => (
                <article key={item.id} className="list-item">
                  <strong><Megaphone size={16} /> {item.title}</strong>
                  <p>{item.body}</p>
                  <small>{fmtDate(item.published_at || item.created_at)} · {t("Barangay announcement")}</small>
                </article>
              ))}
            </div>

            <div className="card-head notification-title notif-card-section-row">
              <h3 className="notif-card-section"><Bell size={15} aria-hidden="true" /> {t("Report updates")}</h3>
              <button type="button" className="btn btn-outline" onClick={onMarkAllRead} disabled={unread === 0}>{t("Mark all as read")}</button>
            </div>
            {notifications.length === 0 && <p className="empty">{t("You're all caught up.")}</p>}
            <div className="stack">
              {notifications.map((item) => (
                <article key={item.id} className={`list-item row ${item.read ? "" : "unread"}`}>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.body}</p>
                    <small>{item.time}</small>
                  </div>
                  <div className="row-actions">
                    {!item.read && <button type="button" className="link-btn" onClick={() => onMarkRead(item.id)}>{t("Mark as read")}</button>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
