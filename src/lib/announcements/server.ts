import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { jsonError } from "@/lib/http";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export const ANNOUNCEMENT_COLUMNS = "id,title,body,is_published,created_at,updated_at,published_at,created_by";
export const ANNOUNCEMENT_INPUT_ERROR = "Enter a title (1–180 characters) and announcement (1–10,000 characters).";
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Trimmed title and body, or null when either is empty or too long. */
export function parseAnnouncementText(body: Record<string, unknown>) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const content = typeof body.body === "string" ? body.body.trim() : "";
  if (!title || title.length > 180 || !content || content.length > 10000) return null;
  return { title, body: content };
}

/** Adds the "announcement published" entry to the admin activity feed. Failures are logged, not thrown. */
export async function notifyAnnouncementPublished(admin: AdminClient, announcement: { id: string; title: string }) {
  const { error } = await admin.from("admin_notifications").insert({ event_type: "announcement.published", message: `Announcement published: ${announcement.title}`, subject_id: announcement.id });
  if (error) console.error("Could not create announcement notification", error);
}

export function announcementWriteError(error: unknown) {
  const dbError = error as { code?: string; message?: string; details?: string; hint?: string };
  console.error("Announcement write failed", { code: dbError.code, message: dbError.message, details: dbError.details, hint: dbError.hint });
  if (dbError.code === "42P01" || dbError.code === "PGRST205") {
    return jsonError("The announcements table is missing from this Supabase project. Apply migration 202611250002_admin_announcements_notifications.sql, then retry.", 500);
  }
  if (dbError.code === "42501") {
    return jsonError("Supabase denied the announcement write. Check that the server is configured with its Supabase secret/service-role key.", 500);
  }
  if (dbError.code === "23503") {
    return jsonError("Your account is not linked to an Auth user. Refresh your session and try again.", 400);
  }
  return jsonError("Unable to save announcement. Check the server log for the Supabase error details.", 500);
}
