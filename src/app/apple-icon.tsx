import { ImageResponse } from "next/og";
import { logoElement } from "@/lib/brand/logo";

// iPhone / iPad home-screen icon. Full-bleed square: iOS rounds the corners itself.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(logoElement({ size: 180, radius: 0, scale: 0.62 }), size);
}
