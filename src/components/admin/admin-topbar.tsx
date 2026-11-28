"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Check, LoaderCircle, LogOut, Moon, Monitor, Pencil, Sun, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { readSavedTheme, resolveTheme, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";
import { usePopoverDismiss } from "@/lib/hooks/use-dismiss";

type Notification = { id: string; event_type: string; message: string; created_at: string; read_at: string | null };
type Menu = "notifications" | "appearance" | "profile";

/** Where a notification leads: the page that manages what it is about. */
function notificationHref(item: Notification) {
  return item.event_type === "account.created" ? "/admin/users" : item.event_type === "announcement.published" ? "/admin/announcements" : null;
}
type Feed = { notifications?: Notification[]; unreadCount?: number; hasMore?: boolean };

/** Returns null when offline or on an error, so the last known feed stays visible. */
async function fetchFeed(offset: number): Promise<Feed | null> {
  try {
    const response = await fetch(`/api/admin/notifications?offset=${offset}`, { cache: "no-store" });
    return response.ok ? await response.json() as Feed : null;
  } catch {
    return null;
  }
}

export function AdminTopbar({ email, initialName, initialAvatarUrl }: { email: string; initialName: string; initialAvatarUrl: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [menu, setMenu] = useState<Menu | null>(null);
  const appearanceRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [theme, setTheme] = useState<Theme>(readSavedTheme);
  const avatarUrl = initialAvatarUrl;
  const closeMenu = useCallback(() => setMenu(null), []);
  const toggleMenu = (name: Menu) => setMenu((current) => (current === name ? null : name));
  // Each menu's wrap holds its trigger, so pressing the trigger just toggles (no dismiss-then-reopen).
  const openMenuRef = menu === "appearance" ? appearanceRef : menu === "notifications" ? notificationsRef : profileRef;
  usePopoverDismiss(menu !== null, closeMenu, openMenuRef);
  // Any navigation (a notification link, Edit profile, the sidebar) closes the open menu.
  // Reset during render when the path changes, rather than in an effect.
  const [menuPathname, setMenuPathname] = useState(pathname);
  if (menuPathname !== pathname) {
    setMenuPathname(pathname);
    setMenu(null);
  }

  const applyFeed = useCallback((feed: Feed, append: boolean) => {
    const received = feed.notifications ?? [];
    setNotifications((current) => append ? [...current.filter((item) => !received.some((newItem) => newItem.id === item.id)), ...received] : received);
    setUnreadCount(feed.unreadCount ?? 0);
    setHasMore(Boolean(feed.hasMore));
    return received;
  }, []);

  const loadNotifications = useCallback(async (offset = 0, append = false) => {
    const feed = await fetchFeed(offset);
    return feed ? applyFeed(feed, append) : [];
  }, [applyFeed]);

  useEffect(() => {
    const client = createSupabaseBrowserClient();
    let active = true;
    const refresh = () => { void fetchFeed(0).then((feed) => { if (active && feed) applyFeed(feed, false); }); };
    const channel = client.channel("admin-notification-feed").on("postgres_changes", { event: "*", schema: "public", table: "admin_notifications" }, refresh).subscribe();
    refresh();
    return () => { active = false; void client.removeChannel(channel); };
  }, [applyFeed]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { document.documentElement.dataset.theme = resolveTheme(theme, media.matches); };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  function chooseTheme(value: Theme) {
    setTheme(value);
    try { localStorage.setItem(THEME_STORAGE_KEY, value); } catch { /* storage disabled */ }
    setMenu(null);
  }

  async function markRead(rows: Notification[]) {
    const unread = rows.filter((item) => !item.read_at).map((item) => item.id);
    if (!unread.length) return;
    const response = await fetch("/api/admin/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: unread }) });
    if (!response.ok) return;
    const readAt = new Date().toISOString();
    setNotifications((items) => items.map((item) => unread.includes(item.id) ? { ...item, read_at: readAt } : item));
    setUnreadCount((count) => Math.max(0, count - unread.length));
  }

  async function toggleNotifications() {
    const next = menu === "notifications" ? null : "notifications";
    setMenu(next);
    if (next) {
      setLoading(true);
      const current = await loadNotifications(0, false);
      setLoading(false);
      await markRead(current);
    }
  }

  async function loadOlder() {
    setLoadingOlder(true);
    const rows = await loadNotifications(notifications.length, true);
    await markRead(rows);
    setLoadingOlder(false);
  }

  async function signOut() {
    await createSupabaseBrowserClient().auth.signOut();
    router.replace("/login"); router.refresh();
  }

  return <div className="admin-topbar">
    <div className="topbar-actions">
      <div className="topbar-popover-wrap theme-wrap" ref={appearanceRef}>
        <button type="button" className="theme-control" aria-label="Appearance" aria-haspopup="menu" aria-expanded={menu === "appearance"} onClick={() => toggleMenu("appearance")}>
          <Monitor size={15} /><span>Appearance</span>
        </button>
        {menu === "appearance" && <div className="topbar-popover appearance-popover" role="menu" aria-label="Appearance">
          {(["system", "light", "dark"] as const).map((value) => <button type="button" role="menuitemradio" aria-checked={theme === value} className={`appearance-option ${theme === value ? "selected" : ""}`} key={value} onClick={() => chooseTheme(value)}>
            {value === "system" ? <Monitor size={15} /> : value === "light" ? <Sun size={15} /> : <Moon size={15} />}<span>{value === "system" ? "Use system" : value === "light" ? "Light mode" : "Dark mode"}</span>{theme === value && <Check size={14} />}
          </button>)}
        </div>}
      </div>
      <div className="topbar-popover-wrap" ref={notificationsRef}>
        <button type="button" className="icon-button" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} aria-expanded={menu === "notifications"} onClick={() => void toggleNotifications()}>
          <Bell size={17} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
        </button>
        {menu === "notifications" && <div className="topbar-popover notification-popover" role="dialog" aria-label="Notifications">
          <div className="popover-heading"><div><strong>Notifications</strong><small>{unreadCount ? `${unreadCount} unread` : "You're all caught up"}</small></div><button type="button" className="popover-close" aria-label="Close notifications" onClick={closeMenu}><X size={16} /></button></div>
          {loading ? <div className="popover-empty"><LoaderCircle className="spin" size={17} /> Loading…</div> : notifications.length ? <><div className="notification-list">{notifications.map((item) => {
            const href = notificationHref(item);
            const className = `notification-item ${item.read_at ? "read" : "unread"}`;
            const content = <><span className="notification-item-icon">{item.event_type === "account.created" ? "U" : "A"}</span><div><p>{item.message}</p><time>{new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}</time></div>{item.read_at && <Check size={14} className="read-check" />}</>;
            // Closing on click (not only on navigation) also covers a link to the page already open.
            return href
              ? <Link key={item.id} href={href} className={`${className} notification-link`} onClick={closeMenu}>{content}</Link>
              : <div key={item.id} className={className}>{content}</div>;
          })}</div>{hasMore && <button className="load-older-button" type="button" disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder ? "Loading…" : "Load older notifications"}</button>}</> : <div className="popover-empty">No notifications yet.</div>}
        </div>}
      </div>
      <div className="topbar-popover-wrap" ref={profileRef}>
        <button type="button" className="mini-avatar avatar-trigger" aria-label="Open profile menu" aria-haspopup="menu" aria-expanded={menu === "profile"} onClick={() => toggleMenu("profile")}>{avatarUrl ? <img src={avatarUrl} alt="" /> : "AB"}</button>
        {menu === "profile" && <div className="topbar-popover profile-popover">
          <div className="profile-summary"><span className="profile-avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : "AB"}</span><span><strong>{initialName || "Administrator"}</strong><small>{email}</small></span></div><Link href="/admin/profile" className="profile-menu-item" onClick={closeMenu}><Pencil size={15} />Edit profile</Link><button type="button" className="profile-menu-item" onClick={() => { closeMenu(); void signOut(); }}><LogOut size={15} />Sign out</button>
        </div>}
      </div>
    </div>
  </div>;
}
