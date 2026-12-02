"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { dmClient } from "./dm";

/**
 * App-wide "who is online" via Supabase Realtime Presence. One shared channel per
 * browser tab; every component that needs it holds a reference, and the channel
 * closes when the last one unmounts. Presence carries only the account id.
 */
const EMPTY = new Set<string>();
let channel: RealtimeChannel | null = null;
let holders = 0;
let snapshot: Set<string> = EMPTY;
const listeners = new Set<() => void>();

function publish(next: Set<string>) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function join(viewerId: string) {
  holders += 1;
  if (channel) return;
  const supabase = dmClient();
  const presence = supabase.channel("dm-online", { config: { presence: { key: viewerId } } });
  presence
    .on("presence", { event: "sync" }, () => publish(new Set(Object.keys(presence.presenceState()))))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") void presence.track({ online_at: new Date().toISOString() });
    });
  channel = presence;
}

function leave() {
  holders = Math.max(0, holders - 1);
  if (holders > 0 || !channel) return;
  void dmClient().removeChannel(channel);
  channel = null;
  publish(EMPTY);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const getSnapshot = () => snapshot;
const getServerSnapshot = () => EMPTY;

/** Marks the viewer online while mounted and returns the ids of everyone online. */
export function useDmPresence(viewerId: string | null | undefined) {
  useEffect(() => {
    if (!viewerId) return undefined;
    join(viewerId);
    return leave;
  }, [viewerId]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
