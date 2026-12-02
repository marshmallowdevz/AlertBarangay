import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/** Direct messages between a resident and a barangay official. Tables, RLS and RPCs: migration 20261129090000. */

export type DmRole = "resident" | "official";

export type Conversation = {
  id: string;
  other_id: string;
  other_name: string;
  other_role: DmRole;
  other_position: string | null;
  other_avatar_url: string | null;
  last_message_text: string | null;
  last_message_at: string | null;
  unread_count: number;
  created_at: string;
};

export type DirectMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  attachment_url: string | null;
  incident_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
};

export type Contact = { id: string; full_name: string; role: DmRole; position: string | null; avatar_url: string | null };

export type IncidentSummary = { id: string; eid: string; type: string; status: string; created_at: string; location_text: string | null; description?: string | null };

/** A request from elsewhere in the app to open the messenger in a given state. */
export type MessengerRequest = {
  /** Open (or create) the conversation with this person. */
  peerId?: string;
  /** Pre-attach this incident in the composer. */
  incidentId?: string;
  /** Open the New message picker (used when the person isn't known yet). */
  pickRecipient?: boolean;
  /** Changes on every request so the same request can be made twice. */
  nonce: number;
};

export const ATTACHMENT_BUCKET = "direct-message-attachments";
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const MESSAGE_COLUMNS = "id, conversation_id, sender_id, content, attachment_url, incident_id, is_read, read_at, created_at";
export const INCIDENT_COLUMNS = "id, eid, type, status, created_at, location_text, description";

const INCIDENT_TYPE_LABELS: Record<string, string> = {
  fire: "Fire", medical: "Medical", flood: "Flood", crime: "Crime", accident: "Accident",
  electrical_hazard: "Electrical hazard", garbage_collection: "Garbage collection",
  road_damage: "Road damage", water_problems: "Water problems", other: "Other",
};
export const incidentTypeLabel = (type: string) => INCIDENT_TYPE_LABELS[type] ?? "Incident";

let client: ReturnType<typeof createSupabaseBrowserClient> | null = null;
/** The shared browser client (same cookie session as the rest of the app). */
export function dmClient() {
  client ??= createSupabaseBrowserClient();
  return client;
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

/** "now", "5m", "3h", "Yesterday", "Mon", "Nov 3" for the thread list. */
export function relativeStamp(iso: string | null, now = Date.now()) {
  if (!iso) return "";
  const time = new Date(iso).getTime();
  const minutes = Math.round((now - time) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const date = new Date(time);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  if (now - time < 6 * 86_400_000) return date.toLocaleDateString("en-PH", { weekday: "short" });
  return date.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
}

/** Label for the day separators in a chat. */
export function dayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });

export function describeError(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string" && error.message) {
    if ("code" in error && (error.code === "42P01" || error.code === "PGRST202" || error.code === "PGRST205")) {
      return "Direct messages aren't set up on this database yet. Apply migration 20261129090000_direct_messages.sql.";
    }
    return error.message;
  }
  return fallback;
}
