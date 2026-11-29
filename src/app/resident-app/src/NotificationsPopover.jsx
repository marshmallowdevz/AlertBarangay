import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Bell, Megaphone, X } from "lucide-react";

const LEAVE_MS = 220;
const MAX_STORED_DISMISSALS = 400;

const storageKey = (userId) => `alertbarangay-dismissed-notifs:${userId}`;

function loadDismissed(userId) {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    const list = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

function saveDismissed(userId, set) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify([...set].slice(-MAX_STORED_DISMISSALS)));
  } catch { /* storage unavailable: dismissals last for this session only */ }
}

/** Short relative time: "now", "5m", "3h", "2d", then a short date. */
function shortTime(value, language) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return language === "fil" ? "ngayon" : "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return date.toLocaleDateString(language === "fil" ? "fil-PH" : "en-PH", {
    month: "short", day: "numeric", ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
}

/**
 * Top-bar bell with a Facebook-style notifications popover: report updates and barangay
 * announcements in one compact list, with per-item dismiss, an All / Unread filter and
 * "Clear all". Dismissals are remembered per user in this browser; dismissing or opening an
 * unread report update also marks it as read on the server.
 */
export default function NotificationsPopover({
  open, onOpenChange, userId, t, language,
  announcements, announcementsStatus, notifications, onMarkRead, onMarkAllRead, onOpenReport,
}) {
  const panelId = useId();
  const wrapRef = useRef(null);
  const bellRef = useRef(null);
  const timersRef = useRef(new Set());
  const [filter, setFilter] = useState("all");
  const [dismissed, setDismissed] = useState(() => loadDismissed(userId));
  const [leaving, setLeaving] = useState(() => new Set());
  const [expanded, setExpanded] = useState(null);

  // Reload remembered dismissals if the signed-in resident changes (adjusting state during render).
  const [dismissedOwner, setDismissedOwner] = useState(userId);
  if (dismissedOwner !== userId) {
    setDismissedOwner(userId);
    setDismissed(loadDismissed(userId));
  }
  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  const close = useCallback((restoreFocus = false) => {
    onOpenChange(false);
    if (restoreFocus) bellRef.current?.focus();
  }, [onOpenChange]);

  // Close on outside press or Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) close();
    };
    const onKey = (event) => { if (event.key === "Escape") close(true); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const items = useMemo(() => [
    ...notifications.map((n) => ({
      key: `n-${n.id}`, kind: "update", id: n.id, incidentId: n.incidentId,
      title: n.title, body: n.body, at: n.createdAt, unread: !n.read,
    })),
    ...announcements.map((a) => ({
      key: `a-${a.id}`, kind: "announcement", id: a.id,
      title: a.title, body: a.body, at: a.published_at || a.created_at, unread: false,
    })),
  ]
    .filter((item) => !dismissed.has(item.key))
    .sort((left, right) => new Date(right.at || 0) - new Date(left.at || 0)), [notifications, announcements, dismissed]);

  // Items fading out no longer count, so the badge drops the moment you dismiss.
  const unreadCount = items.filter((item) => item.unread && !leaving.has(item.key)).length;
  const shown = filter === "unread" ? items.filter((item) => item.unread || leaving.has(item.key)) : items;
  const visibleCount = shown.filter((item) => !leaving.has(item.key)).length;

  const dismiss = (targets) => {
    const list = targets.filter((item) => !leaving.has(item.key));
    if (list.length === 0) return;
    const keys = list.map((item) => item.key);
    const unreadUpdates = list.filter((item) => item.kind === "update" && item.unread);
    if (unreadUpdates.length > 1) onMarkAllRead();
    else unreadUpdates.forEach((item) => onMarkRead(item.id));

    setLeaving((current) => new Set([...current, ...keys]));
    const timer = setTimeout(() => {
      timersRef.current.delete(timer);
      setDismissed((current) => {
        const next = new Set([...current, ...keys]);
        saveDismissed(userId, next);
        return next;
      });
      setLeaving((current) => {
        const next = new Set(current);
        keys.forEach((key) => next.delete(key));
        return next;
      });
    }, LEAVE_MS);
    timersRef.current.add(timer);
  };

  const activate = (item) => {
    if (item.kind === "update" && item.unread) onMarkRead(item.id);
    if (item.kind === "update" && item.incidentId && onOpenReport(item.incidentId)) {
      close();
      return;
    }
    setExpanded((current) => (current === item.key ? null : item.key));
  };

  const loadingAnnouncements = announcementsStatus === null && announcements.length === 0;

  return (
    <div className="notif-pop-wrap" ref={wrapRef}>
      <button
        ref={bellRef}
        type="button"
        className={`bell-btn ${open ? "active" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unreadCount > 0 ? `${t("Notifications")}, ${unreadCount} ${t("unread")}` : t("Notifications")}
        title={t("Notifications")}
        onClick={() => onOpenChange(!open)}
      >
        <Bell size={21} />
        {unreadCount > 0 && <span className="bell-badge" aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>

      {open && (
        <div id={panelId} className="dropdown notif-pop" role="dialog" aria-label={t("Notifications")}>
          <div className="notif-pop-head">
            <h2>{t("Notifications")}</h2>
            <button type="button" className="notif-pop-clear" onClick={() => dismiss(shown)} disabled={visibleCount === 0}>
              {t("Clear all")}
            </button>
          </div>
          <div className="notif-pop-filters" role="group" aria-label={t("Filter notifications")}>
            {["all", "unread"].map((value) => (
              <button
                key={value}
                type="button"
                className={`notif-pill ${filter === value ? "active" : ""}`}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {value === "all" ? t("All") : t("Unread")}
                {value === "unread" && unreadCount > 0 && <span className="notif-pill-count">{unreadCount}</span>}
              </button>
            ))}
          </div>

          <ul className="notif-pop-list">
            {shown.map((item) => {
              const Icon = item.kind === "announcement" ? Megaphone : Bell;
              const isLeaving = leaving.has(item.key);
              return (
                <li key={item.key} className={`notif-row-wrap ${isLeaving ? "leaving" : ""}`} inert={isLeaving}>
                  <div className={`notif-row ${item.unread ? "unread" : ""}`}>
                    <button type="button" className="notif-row-main" onClick={() => activate(item)} aria-expanded={expanded === item.key}>
                      <span className={`notif-row-icon ${item.kind}`} aria-hidden="true"><Icon size={16} /></span>
                      <span className="notif-row-text">
                        <span className={`notif-row-copy ${expanded === item.key ? "expanded" : ""}`}>
                          <strong>{item.title}</strong>
                          {item.body && <> {item.body}</>}
                        </span>
                        <small>
                          {item.kind === "announcement" ? t("Barangay announcement") : t("Report update")}
                          {item.at && <> · <time dateTime={item.at}>{shortTime(item.at, language)}</time></>}
                        </small>
                      </span>
                      {item.unread && <span className="notif-row-dot" aria-label={t("unread")} />}
                    </button>
                    <button
                      type="button"
                      className="notif-row-dismiss"
                      onClick={() => dismiss([item])}
                      aria-label={`${t("Dismiss")}: ${item.title}`}
                      title={t("Dismiss")}
                    >
                      <X size={15} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {visibleCount === 0 && (
            <div className="notif-pop-empty">
              <Bell size={28} aria-hidden="true" />
              <p>{loadingAnnouncements ? t("Loading…") : filter === "unread" ? t("No unread notifications") : t("No new notifications")}</p>
            </div>
          )}
          {announcementsStatus === "error" && (
            <p className="notif-pop-note">{t("Announcements couldn't be loaded. Check your connection and try again.")}</p>
          )}
        </div>
      )}
    </div>
  );
}
