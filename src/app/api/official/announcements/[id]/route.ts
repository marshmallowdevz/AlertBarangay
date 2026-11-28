import { requireStaffApi } from "@/lib/auth/require-staff-api";
import { jsonError } from "@/lib/http";
import { withAnnouncementAuthors } from "@/lib/admin/announcement-authors";
import { ANNOUNCEMENT_COLUMNS, ANNOUNCEMENT_INPUT_ERROR, UUID_PATTERN, announcementWriteError, parseAnnouncementText } from "@/lib/announcements/server";

type Context = { params: Promise<{ id: string }> };
type StaffAccess = Exclude<Awaited<ReturnType<typeof requireStaffApi>>, { response: Response }>;

/** Officials may change only their own posts; admins may change any. */
async function findOwnedAnnouncement(access: StaffAccess, id: string) {
  if (!UUID_PATTERN.test(id)) return { response: jsonError("Invalid announcement ID.", 400) };
  const { data, error } = await access.admin.from("announcements").select("id,created_by").eq("id", id).maybeSingle();
  if (error) {
    console.error("Announcement lookup failed", { code: error.code, message: error.message });
    return { response: jsonError("Unable to load this announcement.", 500) };
  }
  if (!data) return { response: jsonError("Announcement not found.", 404) };
  if (access.role !== "admin" && data.created_by !== access.user.id) {
    return { response: jsonError("You can only change announcements you posted.", 403) };
  }
  return { ok: true as const };
}

export async function PATCH(request: Request, { params }: Context) {
  const access = await requireStaffApi();
  if ("response" in access) return access.response;
  const { id } = await params;
  const owned = await findOwnedAnnouncement(access, id);
  if ("response" in owned) return owned.response;
  try {
    const text = parseAnnouncementText(await request.json());
    if (!text) return jsonError(ANNOUNCEMENT_INPUT_ERROR, 400);
    const { data, error } = await access.admin.from("announcements").update(text).eq("id", id).select(ANNOUNCEMENT_COLUMNS).maybeSingle();
    if (error) throw error;
    if (!data) return jsonError("Announcement not found.", 404);
    const [announcement] = await withAnnouncementAuthors(access.admin, [data]);
    return Response.json({ announcement });
  } catch (error) {
    return announcementWriteError(error);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const access = await requireStaffApi();
  if ("response" in access) return access.response;
  const { id } = await params;
  const owned = await findOwnedAnnouncement(access, id);
  if ("response" in owned) return owned.response;
  const { error, count } = await access.admin.from("announcements").delete({ count: "exact" }).eq("id", id);
  if (error) return jsonError("Unable to delete announcement.", 500);
  if (count === 0) return jsonError("Announcement not found.", 404);
  return Response.json({ ok: true });
}
