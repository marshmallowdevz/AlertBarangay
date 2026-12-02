"use client";

import { useEffect, useState } from "react";
import { dmClient } from "./dm";
import { useDmPresence } from "./presence";

/**
 * Live count of unread direct messages sent to `viewerId`, for the Message nav badge.
 * RLS limits the count to the viewer's own conversations. Recounts on any message
 * insert or read-receipt update the viewer can see.
 *
 * Mounted app-wide by the nav, so it also keeps the viewer marked online for chat headers.
 */
export function useDmUnreadCount(viewerId: string | null | undefined) {
  const [count, setCount] = useState(0);
  useDmPresence(viewerId);

  useEffect(() => {
    if (!viewerId) return undefined;
    const supabase = dmClient();
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const recount = async () => {
      const { count: unread, error } = await supabase.from("direct_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false)
        .neq("sender_id", viewerId);
      if (active && !error) setCount(unread ?? 0);
    };
    // Bursts (marking a whole thread read) collapse into one recount.
    const scheduleRecount = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void recount(); }, 250);
    };

    void recount();
    const channel = supabase.channel(`dm-unread-${viewerId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages" }, scheduleRecount)
      .subscribe();
    return () => {
      active = false;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [viewerId]);

  return viewerId ? count : 0;
}
