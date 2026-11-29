import { createElement, type ReactElement } from "react";

/**
 * The AlertBarangay logo: a dark maroon shield-check on a warm cream rounded square
 * (the same mark as the admin sidebar badge, Lucide's ShieldCheck).
 *
 * Used by src/app/icon.tsx and src/app/apple-icon.tsx (favicon / Apple touch icon) and by
 * scripts/generate-icons.mjs (PWA and Android launcher icons). Written without JSX so the
 * Node script can import it directly.
 */
export const BRAND_CREAM = "#F7F3EB";
export const BRAND_MAROON = "#42181c";

// Lucide "shield-check" (24×24 viewBox, ISC licence).
const SHIELD = "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z";
const CHECK = "m9 12 2 2 4-4";

export type LogoOptions = {
  /** Output width and height in px. */
  size: number;
  /** Corner radius as a fraction of the size (0 = square, 0.5 = circle). */
  radius?: number;
  /** Shield size as a fraction of the canvas. */
  scale?: number;
  /** Stroke width in the 24-unit icon grid (thicker reads better at tiny sizes). */
  stroke?: number;
  /** Background; "transparent" for Android adaptive-icon foregrounds. */
  background?: string;
};

/** The logo as an element for next/og ImageResponse. */
export function logoElement({ size, radius = 0.22, scale = 0.64, stroke = 2.2, background = BRAND_CREAM }: LogoOptions): ReactElement {
  const icon = Math.round(size * scale);
  const svg = createElement("svg", {
    width: icon, height: icon, viewBox: "0 0 24 24", fill: "none",
    stroke: BRAND_MAROON, strokeWidth: stroke, strokeLinecap: "round", strokeLinejoin: "round",
  },
  createElement("path", { d: SHIELD }),
  createElement("path", { d: CHECK }));

  return createElement("div", {
    style: {
      width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
      background, borderRadius: Math.round(size * radius),
    },
  }, svg);
}
