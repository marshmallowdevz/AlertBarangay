import { NextResponse, type NextRequest } from "next/server";

// Short link to the sign-up form, which lives on /login (see src/app/login/page.tsx).
export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/login#signup", request.nextUrl.origin));
}
