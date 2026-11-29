/** System administrator contact shown on the public Help page (/help). Update it here only. */
export const SUPPORT_EMAIL = "cherries0525@gmail.com";
export const SUPPORT_EMAIL_SUBJECT = "AlertBarangay Support";
export const SUPPORT_PHONE = "09285964411";
/** International (E.164) form for tel: links. */
export const SUPPORT_PHONE_E164 = "+639285964411";

export const supportMailto = () => `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(SUPPORT_EMAIL_SUBJECT)}`;
export const supportTel = () => `tel:${SUPPORT_PHONE_E164}`;
