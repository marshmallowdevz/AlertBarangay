import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { jsonError } from "@/lib/http";
import { adminAccessResponse, requireAdmin } from "@/lib/supabase/guard";
import { ANNOUNCEMENT_COLUMNS, ANNOUNCEMENT_INPUT_ERROR, UUID_PATTERN, notifyAnnouncementPublished, parseAnnouncementText } from "@/lib/announcements/server";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const access = await requireAdmin();
  if (!access.ok) return adminAccessResponse(access);
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return jsonError("Invalid announcement ID.", 400);
  try {
    const body = await request.json();
    const text = parseAnnouncementText(body);
    if (!text || typeof body.is_published !== "boolean") return jsonError(ANNOUNCEMENT_INPUT_ERROR, 400);
    const is_published = body.is_published;
    const admin = createSupabaseAdminClient();
    const { data: prior, error: readError } = await admin.from("announcements").select("is_published,published_at").eq("id", id).maybeSingle();
    if (readError) throw readError;
    if (!prior) return jsonError("Announcement not found.", 404);
    const publishedAt = is_published ? (prior.published_at ?? new Date().toISOString()) : null;
    const { data, error } = await admin.from("announcements").update({ ...text, is_published, published_at: publishedAt }).eq("id", id).select(ANNOUNCEMENT_COLUMNS).maybeSingle();
    if (error) throw error;
    if (!data) return jsonError("Announcement not found.", 404);
    if (!prior.is_published && data.is_published) await notifyAnnouncementPublished(admin, data);
    return Response.json({ announcement: data });
  } catch (error) {
    console.error("Announcement update failed", error);
    return jsonError("Unable to update announcement.", 500);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const access = await requireAdmin();
  if (!access.ok) return adminAccessResponse(access);
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return jsonError("Invalid announcement ID.", 400);
  const { error, count } = await createSupabaseAdminClient().from("announcements").delete({ count: "exact" }).eq("id", id);
  if (error) return jsonError("Unable to delete announcement.", 500);
  if (count === 0) return jsonError("Announcement not found.", 404);
  return Response.json({ ok: true });
}
