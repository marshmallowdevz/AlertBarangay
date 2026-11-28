import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { jsonError } from "@/lib/http";
import { adminAccessResponse, requireAdmin } from "@/lib/supabase/guard";
import { withAnnouncementAuthors } from "@/lib/admin/announcement-authors";
import { ANNOUNCEMENT_COLUMNS, ANNOUNCEMENT_INPUT_ERROR, announcementWriteError, notifyAnnouncementPublished, parseAnnouncementText } from "@/lib/announcements/server";

export async function GET() {
  const access = await requireAdmin();
  if (!access.ok) return adminAccessResponse(access);
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("announcements")
    .select(ANNOUNCEMENT_COLUMNS).order("created_at", { ascending: false });
  if (error) return jsonError("Unable to load announcements.", 500);
  const announcements = await withAnnouncementAuthors(admin, data);
  return Response.json({ announcements }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const access = await requireAdmin();
  if (!access.ok) return adminAccessResponse(access);
  try {
    const body = await request.json();
    const text = parseAnnouncementText(body);
    if (!text) return jsonError(ANNOUNCEMENT_INPUT_ERROR, 400);
    const is_published = body.is_published === true;
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("announcements").insert({ ...text, is_published, created_by: access.actor.id, published_at: is_published ? new Date().toISOString() : null }).select(ANNOUNCEMENT_COLUMNS).single();
    if (error) throw error;
    if (is_published) await notifyAnnouncementPublished(admin, data);
    return Response.json({ announcement: data }, { status: 201 });
  } catch (error) {
    return announcementWriteError(error);
  }
}
