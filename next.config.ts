import type { NextConfig } from "next";

const securityHeaders = [
  // Stop other sites from framing the dashboard (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Location is used by the resident incident form on this site only.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // public/downloads/*.apk: Android needs this type to offer "Install", and with
      // X-Content-Type-Options: nosniff a wrong type can't be corrected by the browser.
      {
        source: "/downloads/:file(.+\\.apk)",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: 'attachment; filename="AlertBarangay.apk"' },
          { key: "Cache-Control", value: "public, max-age=300, must-revalidate" },
        ],
      },
    ];
  },
  // Browsers and crawlers that ask for /favicon.ico directly get the generated logo (src/app/icon.tsx),
  // and iOS asking for the conventional apple-touch-icon paths gets the 180x180 one (src/app/apple-icon.tsx).
  async rewrites() {
    return [
      { source: "/favicon.ico", destination: "/icon/32" },
      { source: "/apple-touch-icon.png", destination: "/apple-icon" },
      { source: "/apple-touch-icon-precomposed.png", destination: "/apple-icon" },
    ];
  },
};

export default nextConfig;
