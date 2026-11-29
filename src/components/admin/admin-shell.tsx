"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AdminSidebar } from "@/components/admin/sidebar";
import { AdminTopbar } from "@/components/admin/admin-topbar";
import { AccessNotice } from "@/components/ui/access-notice";

export function AdminShell({ userId, email, fullName, avatarUrl, children }: { userId: string; email: string; fullName: string; avatarUrl: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const pathname = usePathname();

  // <main> is the scroll container (the window never scrolls), so start each page at the top.
  // Filter changes only touch the query string and keep their scroll position.
  useEffect(() => { mainRef.current?.scrollTo({ top: 0 }); }, [pathname]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 720px)");
    const syncToViewport = () => setCollapsed(media.matches);
    syncToViewport();
    media.addEventListener("change", syncToViewport);
    return () => media.removeEventListener("change", syncToViewport);
  }, []);

  return <div className={`app-shell admin-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
    <AdminSidebar email={email} fullName={fullName} avatarUrl={avatarUrl} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
    {!collapsed && <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setCollapsed(true)} />}
    <Suspense fallback={null}><AccessNotice /></Suspense>
    <main ref={mainRef} className="main-content"><AdminTopbar userId={userId} email={email} initialName={fullName} initialAvatarUrl={avatarUrl} />{children}</main>
  </div>;
}
