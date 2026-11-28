import { requireStaffApi } from "@/lib/auth/require-staff-api";
import { jsonError } from "@/lib/http";

/**
 * Registered residents for the official dashboard. Runs on the server after checking the caller
 * is an active official or admin, so it doesn't depend on the profiles RLS policies being applied
 * in every database. Returns public account details only (no email or phone).
 */
export async function GET() {
  const access = await requireStaffApi();
  if ("response" in access) return access.response;

  const { data, error } = await access.admin
    .from("profiles")
    .select("id, full_name, avatar_url, is_active, created_at")
    .eq("role", "resident")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.error("Resident list lookup failed", { code: error.code, message: error.message });
    return jsonError("Registered residents could not be loaded.", 500);
  }
  return Response.json({ residents: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
