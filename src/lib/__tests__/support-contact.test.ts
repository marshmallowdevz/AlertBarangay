import { describe, expect, it } from "vitest";
import { getRequiredRole } from "@/lib/auth/roles";
import { SUPPORT_EMAIL, SUPPORT_PHONE, supportMailto, supportTel } from "@/lib/support-contact";
import { dictionaries, languages } from "@/lib/i18n/messages";

describe("help page", () => {
  it("is public: no role is required to open /help", () => {
    expect(getRequiredRole("/help")).toBeNull();
  });

  it("builds the email and phone links", () => {
    expect(SUPPORT_EMAIL).toBe("cherries0525@gmail.com");
    expect(supportMailto()).toBe("mailto:cherries0525@gmail.com?subject=AlertBarangay%20Support");
    expect(SUPPORT_PHONE).toBe("09285964411");
    expect(supportTel()).toBe("tel:+639285964411");
  });

  it("is translated in every language", () => {
    for (const lang of languages) {
      expect(dictionaries[lang]["login.needHelp"]).toBeTruthy();
      expect(dictionaries[lang]["help.title"]).toBeTruthy();
    }
  });
});
