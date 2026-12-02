import { requireStaffApi } from "@/lib/auth/require-staff-api";
import { jsonError } from "@/lib/http";
import { withAnnouncementAuthors } from "@/lib/admin/announcement-authors";
import { ANNOUNCEMENT_COLUMNS, ANNOUNCEMENT_INPUT_ERROR, announcementWriteError, notifyAnnouncementPublished, parseAnnouncementText } from "@/lib/announcements/server";

/** Published announcements with their authors, for the official dashboard. */
export async function GET() {
  const access = await requireStaffApi();
  if ("response" in access) return access.response;
  const { data, error } = await access.admin.from("announcements").select(ANNOUNCEMENT_COLUMNS)
    .eq("is_published", true).order("published_at", { ascending: false });
  if (error) return jsonError("Unable to load announcements.", 500);
  const announcements = await withAnnouncementAuthors(access.admin, data);
  return Response.json({ announcements }, { headers: { "Cache-Control": "no-store" } });
}

/** Officials post updates straight to the community feed; the server records who posted. */
export async function POST(request: Request) {
  const access = await requireStaffApi();
  if ("response" in access) return access.response;
  try {
    const text = parseAnnouncementText(await request.json());
    if (!text) return jsonError(ANNOUNCEMENT_INPUT_ERROR, 400);
    const { data, error } = await access.admin.from("announcements")
      .insert({ ...text, is_published: true, published_at: new Date().toISOString(), created_by: access.user.id })
      .select(ANNOUNCEMENT_COLUMNS).single();
    if (error) throw error;
    await notifyAnnouncementPublished(access.admin, data);
    const [announcement] = await withAnnouncementAuthors(access.admin, [data]);
    return Response.json({ announcement }, { status: 201 });
  } catch (error) {
    return announcementWriteError(error);
  }
}
