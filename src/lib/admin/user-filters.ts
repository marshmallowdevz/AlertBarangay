import type { UserRole } from "@/types/user";

/** Top tab on User management. */
export type UserGroup = "all" | "residents" | "officials";
export type UserFilters = { group: UserGroup; role: UserRole | "all"; status: "all" | "active" | "disabled" };

export const defaultUserFilters: UserFilters = { group: "all", role: "all", status: "all" };

const groups: readonly UserGroup[] = ["all", "residents", "officials"];
const roles: readonly UserRole[] = ["admin", "official", "resident"];
const statuses = ["active", "disabled"] as const;

type RawParams = { tab?: string | string[]; group?: string | string[]; role?: string | string[]; status?: string | string[] };
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Keep the role filter consistent with the tab it sits under. */
export function normalizeUserFilters({ group, role, status }: UserFilters): UserFilters {
  if (group === "residents") return { group, role: "resident", status };
  if (group === "officials" && role === "resident") return { group, role: "all", status };
  return { group, role, status };
}

/**
 * Reads ?tab=&role=&status= from the URL. `group` is the older name for `tab`.
 * Without a tab, a role-only link opens that role's tab.
 */
export function parseUserFilters(params: RawParams): UserFilters {
  const tab = first(params.tab) || first(params.group);
  const roleParam = first(params.role);
  const statusParam = first(params.status);
  const role = roles.includes(roleParam as UserRole) ? roleParam as UserRole : "all";
  const status = statuses.find((value) => value === statusParam) ?? "all";
  const group = groups.includes(tab as UserGroup) ? tab as UserGroup
    : role === "resident" ? "residents"
      : role === "admin" || role === "official" ? "officials"
        : "all";
  return normalizeUserFilters({ group, role, status });
}

/** Query string for a filter state; defaults are left out so a cleared state is a bare URL. */
export function userFiltersQuery(filters: UserFilters, base?: URLSearchParams) {
  const params = new URLSearchParams(base);
  for (const key of ["tab", "group", "role", "status"]) params.delete(key);
  const { group, role, status } = normalizeUserFilters(filters);
  if (group !== "all") params.set("tab", group);
  if (role !== "all") params.set("role", role);
  if (status !== "all") params.set("status", status);
  return params.toString();
}

export function userManagementHref(filters: Partial<UserFilters>) {
  const query = userFiltersQuery({ ...defaultUserFilters, ...filters });
  return query ? `/admin/users?${query}` : "/admin/users";
}
