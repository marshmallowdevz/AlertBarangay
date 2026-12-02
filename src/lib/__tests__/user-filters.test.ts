import { describe, expect, it } from "vitest";
import { parseUserFilters, userFiltersQuery, userManagementHref } from "@/lib/admin/user-filters";

describe("parseUserFilters", () => {
  it("reads the tab, role and status", () => {
    expect(parseUserFilters({ tab: "officials", role: "admin", status: "active" })).toEqual({ group: "officials", role: "admin", status: "active" });
  });

  it("falls back to defaults for missing or unknown values", () => {
    expect(parseUserFilters({})).toEqual({ group: "all", role: "all", status: "all" });
    expect(parseUserFilters({ tab: "nope", role: "owner", status: "banned" })).toEqual({ group: "all", role: "all", status: "all" });
  });

  it("keeps the role consistent with the tab", () => {
    expect(parseUserFilters({ tab: "residents", role: "admin" })).toEqual({ group: "residents", role: "resident", status: "all" });
    expect(parseUserFilters({ tab: "officials", role: "resident" })).toEqual({ group: "officials", role: "all", status: "all" });
  });

  it("opens the matching tab for role-only and legacy group links", () => {
    expect(parseUserFilters({ role: "official" }).group).toBe("officials");
    expect(parseUserFilters({ role: "resident" }).group).toBe("residents");
    expect(parseUserFilters({ group: "officials" }).group).toBe("officials");
  });
});

describe("userManagementHref", () => {
  it("builds the overview card links", () => {
    expect(userManagementHref({ group: "officials", role: "admin" })).toBe("/admin/users?tab=officials&role=admin");
    expect(userManagementHref({ group: "officials", role: "official" })).toBe("/admin/users?tab=officials&role=official");
    expect(userManagementHref({ group: "residents" })).toBe("/admin/users?tab=residents&role=resident");
    expect(userManagementHref({ status: "active" })).toBe("/admin/users?status=active");
    expect(userManagementHref({ status: "disabled" })).toBe("/admin/users?status=disabled");
  });

  it("returns a bare URL for the cleared state and drops the legacy group param", () => {
    expect(userManagementHref({})).toBe("/admin/users");
    expect(userFiltersQuery({ group: "all", role: "all", status: "all" }, new URLSearchParams("group=officials&q=x"))).toBe("q=x");
  });
});
