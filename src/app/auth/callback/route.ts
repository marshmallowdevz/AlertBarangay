import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Only same-site paths, so the link can't be used to bounce people to another site. */
function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/dashboard";
}

/*
 * Where Supabase email links land (sign-up confirmation; emailRedirectTo in src/app/login/page.tsx).
 * Turns the link into a session cookie, then hands off to /dashboard, which proxy.ts sends on to
 * the right dashboard for the account's role (resident, official or admin).
 *
 * Accepts both link styles:
 * - ?code=…  (the default PKCE link). Only works in the browser that signed up, because the
 *   matching code verifier is a cookie there. Supabase has already confirmed the email before it
 *   redirects here, so if the exchange fails (e.g. the link was opened in Gmail's in-app browser)
 *   the person is asked to sign in, and that works.
 * - ?token_hash=…&type=…  (if the Supabase email template links straight here). Works on any device.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const goTo = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin));

  // Supabase sends ?error=…&error_code=otp_expired when the link was already used or is too old.
  if (params.get("error") || params.get("error_code")) return goTo("/login?notice=link#signin");

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  if (!code && !(tokenHash && type)) return goTo("/login");

  const supabase = await createSupabaseServerClient();
  const { error } = tokenHash && type
    ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    : await supabase.auth.exchangeCodeForSession(code!);

  if (error) {
    console.warn("[auth/callback] could not start a session from the email link", error.message);
    return goTo(code ? "/login?notice=confirmed#signin" : "/login?notice=link#signin");
  }
  return goTo(safeNext(params.get("next")));
}
