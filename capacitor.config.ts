import type { CapacitorConfig } from "@capacitor/cli";
import { loadEnvConfig } from "@next/env";

/*
 * Android app shell for AlertBarangay.
 *
 * AlertBarangay is a Next.js app with server API routes (/api/ai/chat, /api/admin/*,
 * /api/official/*) and Supabase auth, so it can't be a static bundle. The APK is a
 * native shell that loads the DEPLOYED site (server.url). API routes, sign-in and
 * realtime work exactly as on the web, and a web deploy updates the app without a
 * new APK. `capacitor-www/` only holds the "can't reach AlertBarangay" page.
 *
 * Set NEXT_PUBLIC_APP_URL (e.g. in .env.local) to your deployed https URL before
 * running `npm run cap:sync` or `npm run apk:build`.
 */

// Read .env / .env.local the same way Next.js does.
loadEnvConfig(process.cwd());

const PLACEHOLDER_URL = "https://your-deployed-app-url.vercel.app";
const BRAND = "#42181c";

const appUrl = (process.env.NEXT_PUBLIC_APP_URL || PLACEHOLDER_URL).trim().replace(/\/+$/, "");
if (appUrl === PLACEHOLDER_URL) {
  console.warn(`[capacitor] NEXT_PUBLIC_APP_URL is not set; the app will try to load ${PLACEHOLDER_URL}. Set it to your deployed URL and run "npm run cap:sync" again.`);
}
if (!appUrl.startsWith("https://")) {
  console.warn(`[capacitor] ${appUrl} is not https. Android blocks plain http by default; use an https URL.`);
}

const config: CapacitorConfig = {
  appId: "com.alertbarangay.app",
  appName: "AlertBarangay",
  webDir: "capacitor-www",
  backgroundColor: BRAND,
  server: {
    url: appUrl,
    cleartext: false,
    androidScheme: "https",
    // Navigation to the app's own host stays inside the app; other links open in the browser.
    allowNavigation: [new URL(appUrl).host],
    // Shown when the site can't be reached (no internet, server down).
    errorPath: "index.html",
  },
  plugins: {
    // Android 15+ draws apps edge-to-edge. "native" pads the WebView so pages never sit
    // under the status bar or the gesture bar, without changing the web CSS.
    SystemBars: { insetsHandling: "native", style: "DARK" },
    // Older Android versions: maroon status bar with light icons.
    StatusBar: { overlaysWebView: false, style: "DARK", backgroundColor: BRAND },
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: BRAND,
      showSpinner: false,
      androidScaleType: "CENTER_CROP",
    },
  },
};

export default config;
