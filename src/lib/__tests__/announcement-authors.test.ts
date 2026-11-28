import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { resolveAuthorName } = await import("@/lib/admin/announcement-authors");

describe("resolveAuthorName", () => {
  it("prefers the profile name", () => {
    expect(resolveAuthorName("  Aleyah ", { email: "a@x.ph", user_metadata: { full_name: "Other" } })).toBe("Aleyah");
  });

  it("falls back through the sign-up metadata", () => {
    expect(resolveAuthorName("", { email: "a@x.ph", user_metadata: { full_name: "Maria Santos" } })).toBe("Maria Santos");
    expect(resolveAuthorName("", { email: "a@x.ph", user_metadata: { name: "Jose" } })).toBe("Jose");
    expect(resolveAuthorName("", { email: "a@x.ph", user_metadata: { display_name: "Kap. Reyes" } })).toBe("Kap. Reyes");
    expect(resolveAuthorName(null, { email: "a@x.ph", user_metadata: { first_name: "Ana", last_name: "Cruz" } })).toBe("Ana Cruz");
  });

  it("uses a readable email prefix next, and nothing when there is no account", () => {
    expect(resolveAuthorName("", { email: "james.cotiangco@barangay.ph", user_metadata: {} })).toBe("James Cotiangco");
    expect(resolveAuthorName("", null)).toBe("");
  });
});
