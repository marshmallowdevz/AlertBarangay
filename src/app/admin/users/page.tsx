import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UsersDashboard } from "@/components/admin/users-dashboard";
import { parseUserFilters } from "@/lib/admin/user-filters";
import { resolveAppRole } from "@/lib/auth/resolve-app-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "User management" };

type UsersPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function UsersPage({ searchParams }: UsersPageProps) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const resolution = await resolveAppRole(supabase, user.id);
  if (!resolution.ok) redirect("/login?notice=role");
  if (resolution.role !== "admin") redirect(resolution.destination);

  return <UsersDashboard currentUserId={user.id} initialFilters={parseUserFilters(params)} />;
}
