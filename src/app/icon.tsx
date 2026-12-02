import { ImageResponse } from "next/og";
import { logoElement } from "@/lib/brand/logo";

/*
 * Browser tab / bookmark icon (Next.js file convention). Generated at build time as PNGs:
 * /icon/32 (tabs, with a thicker stroke so it stays crisp) and /icon/192 (bookmarks, Android Chrome).
 */
const variants = {
  "32": { size: 32, stroke: 2.6, scale: 0.78 },
  "192": { size: 192, stroke: 2.2, scale: 0.66 },
} as const;

export function generateImageMetadata() {
  return Object.entries(variants).map(([id, { size }]) => ({
    id, size: { width: size, height: size }, contentType: "image/png",
  }));
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  const key = String(await id) as keyof typeof variants;
  const variant = variants[key] ?? variants["32"];
  return new ImageResponse(logoElement(variant), { width: variant.size, height: variant.size });
}
