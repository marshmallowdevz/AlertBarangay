import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getRequiredRole, isLegacyResidentPath } from "@/lib/auth/roles";
import { resolveAppRole } from "@/lib/auth/resolve-app-role";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

// Blocks cross-site form posts or scripts from calling our API with the
// visitor's session cookie (CSRF). Browsers always send Origin on these.
function isCrossSiteWrite(request: NextRequest) {
  if (safeMethods.has(request.method) || !request.nextUrl.pathname.startsWith("/api/")) return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return true;
  }
}

export async function proxy(request: NextRequest) {
  if (isCrossSiteWrite(request)) {
    return Response.json({ error: "Cross-site request blocked." }, { status: 403 });
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();
  const pathname = request.nextUrl.pathname;
  const requiredRole = getRequiredRole(pathname);
  // Entry routes send a signed-in user straight to their own role dashboard.
  const isEntryRoute = pathname === "/" || pathname === "/login" || pathname === "/dashboard";

  const redirectTo = (path: string) => {
    const redirectResponse = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  };

  const { data: maintenanceSettings, error: maintenanceReadError } = await supabase
    .from("system_settings")
    .select("maintenance_mode")
    .eq("id", 1)
    .maybeSingle();
  if (maintenanceReadError) console.error("[maintenance] status lookup failed", maintenanceReadError.message);
  const maintenanceMode = maintenanceSettings?.maintenance_mode === true;

  if (!maintenanceMode && pathname === "/maintenance") return redirectTo("/");
  if (maintenanceMode) {
    const authRoute = pathname === "/login" || pathname === "/auth" || pathname.startsWith("/auth/") || pathname === "/api/auth" || pathname.startsWith("/api/auth/");
    // The public Help page stays reachable so people can still contact the administrator.
    if (authRoute || pathname === "/maintenance" || pathname === "/help") return response;

    const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
    const isAdminApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
    const isApi = pathname === "/api" || pathname.startsWith("/api/");
    let isActiveAdmin = false;
    if (user && (isAdminPage || isAdminApi)) {
      const { data: profile, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (error) console.error("[maintenance] admin profile lookup failed", { userId: user.id, message: error.message });
      isActiveAdmin = profile?.role === "admin" && profile.is_active !== false;
    }

    if (isActiveAdmin) return response;
    if (isApi) return Response.json(
      { error: "AlertBarangay is currently undergoing maintenance. Please try again shortly." },
      { status: 503, headers: { "Retry-After": "120", "Cache-Control": "no-store" } },
    );
    if (isAdminPage && !user) return redirectTo("/login");
    return redirectTo("/maintenance");
  }

  if (!user) {
    if (requiredRole) return redirectTo("/login?notice=signin");
    return response;
  }

  if (!requiredRole && !isEntryRoute) return response;

  let resolution;
  try {
    resolution = await resolveAppRole(supabase, user.id);
  } catch {
    if (requiredRole) return redirectTo("/login?notice=unavailable");
    return response;
  }

  if (!resolution.ok) {
    if (requiredRole || pathname === "/dashboard") return redirectTo("/login?notice=role");
    return response;
  }

  if (isEntryRoute) return redirectTo(resolution.destination);
  // Role-based route protection: a resident can never open /official/* or
  // /admin/*, an official can never open /resident/* or /admin/*, and so on.
  // They land on their own dashboard with a short explanation instead.
  if (requiredRole && resolution.role !== requiredRole) return redirectTo(`${resolution.destination}?notice=forbidden`);
  // Keep old resident URLs working, but never render the retired dashboard.
  if (isLegacyResidentPath(pathname)) return redirectTo("/resident-app");

  return response;
}

// Static assets skip the session check (and stay available in maintenance mode): generated
// icons (/icon/*, /apple-icon), public files and the APK download.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|icon/|apple-icon|downloads/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };
