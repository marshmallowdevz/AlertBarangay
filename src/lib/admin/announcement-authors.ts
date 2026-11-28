import "server-only";

import type { User } from "@supabase/supabase-js";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/types/user";

export type AnnouncementAuthor = { name: string; role: UserRole | null };

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** "maria.santos@x.ph" → "Maria Santos". */
function nameFromEmail(email: string | undefined) {
  const local = text(email).split("@")[0];
  if (!local) return "";
  return local.split(/[._-]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
}

/**
 * Display name with a fixed fallback chain: profile full_name → sign-up metadata
 * (full_name, name, display_name, first_name + last_name) → email prefix → "".
 */
export function resolveAuthorName(profileName: string | null | undefined, user: Pick<User, "email" | "user_metadata"> | null | undefined) {
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  return text(profileName)
    || text(meta.full_name)
    || text(meta.name)
    || text(meta.display_name)
    || [text(meta.first_name), text(meta.last_name)].filter(Boolean).join(" ")
    || nameFromEmail(user?.email)
    || "";
}

/**
 * Adds `author` to each announcement. Runs with the server (service-role) client, so profile
 * RLS never hides an author. `created_by` points at auth.users, so missing profile names fall
 * back to the account's sign-up details. `author` is null only when no author was recorded
 * (rows created before authors were saved) or the account was deleted.
 */
export async function withAnnouncementAuthors<T extends { created_by: string | null }>(admin: AdminClient, rows: T[]) {
  const ids = [...new Set(rows.map((row) => row.created_by).filter((id): id is string => Boolean(id)))];
  const authors = new Map<string, AnnouncementAuthor>();

  if (ids.length) {
    const { data: profiles, error } = await admin.from("profiles").select("id, full_name, role").in("id", ids);
    if (error) console.error("Could not load announcement author profiles", { code: error.code, message: error.message });
    const profileById = new Map((profiles ?? []).map((profile) => [profile.id as string, profile]));

    await Promise.all(ids.map(async (id) => {
      const profile = profileById.get(id);
      const role = (profile?.role ?? null) as UserRole | null;
      let name = text(profile?.full_name);
      let accountExists = Boolean(profile);
      if (!name) {
        const { data, error: userError } = await admin.auth.admin.getUserById(id);
        if (userError) console.error("Could not load announcement author account", { id, message: userError.message });
        accountExists ||= Boolean(data?.user);
        name = resolveAuthorName(profile?.full_name, data?.user);
      }
      // Keep the role even without a name, so the card can still say what kind of account posted.
      if (accountExists) authors.set(id, { name: name || "Unknown", role });
    }));
  }

  return rows.map((row) => ({ ...row, author: row.created_by ? authors.get(row.created_by) ?? null : null }));
}
