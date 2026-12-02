import { NextResponse, type NextRequest } from "next/server";

// Short link to the sign-in form, which lives on /login (see src/app/login/page.tsx).
export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/login#signin", request.nextUrl.origin));
}
