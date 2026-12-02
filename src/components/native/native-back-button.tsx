"use client";

import { useEffect } from "react";

/** Event pages can cancel (preventDefault) to handle the Android Back button themselves. */
export const NATIVE_BACK_EVENT = "alertbarangay:native-back";

/** Home screens: Back here leaves the app (like other Android apps) instead of returning to sign-in. */
const ROOT_PATHS = new Set(["/", "/login", "/resident-app", "/dashboard", "/admin/dashboard", "/official/dashboard", "/maintenance"]);

// Anything open that Escape closes: dialogs, drawers, menus and popovers.
const OPEN_LAYER = [
  '[aria-modal="true"]',
  '[role="dialog"]',
  '[role="menu"]',
  ".aiw-root.open",
].join(",");

function closeTopLayer() {
  const layers = [...document.querySelectorAll<HTMLElement>(OPEN_LAYER)].filter((element) =>
    !element.closest('[aria-hidden="true"], [inert]') && element.getClientRects().length > 0);
  if (!layers.length) return false;
  // Every overlay in the app closes on Escape; send it where focus is (or the body).
  const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  return true;
}

/**
 * Android hardware/gesture Back inside the Capacitor app:
 * 1. close the top open dialog, drawer or menu;
 * 2. else let the current page step back (e.g. the resident app returns to Home);
 * 3. else go back in browser history, unless this is a portal's home screen;
 * 4. else send the app to the background instead of quitting.
 * Does nothing in a normal browser.
 */
export function NativeBackButton() {
  useEffect(() => {
    let removed = false;
    let remove: (() => void) | undefined;
    void (async () => {
      const { Capacitor } = await import("@capacitor/core");
      if (!Capacitor.isNativePlatform()) return;
      const { App } = await import("@capacitor/app");
      const handle = await App.addListener("backButton", ({ canGoBack }) => {
        if (closeTopLayer()) return;
        if (!window.dispatchEvent(new Event(NATIVE_BACK_EVENT, { cancelable: true }))) return;
        const path = window.location.pathname.replace(/\/+$/, "") || "/";
        if (!ROOT_PATHS.has(path) && (canGoBack || window.history.length > 1)) window.history.back();
        else void App.minimizeApp();
      });
      if (removed) void handle.remove();
      else remove = () => void handle.remove();
    })();
    return () => { removed = true; remove?.(); };
  }, []);
  return null;
}

/** True inside the Android app (Capacitor native shell). Safe to call in a browser. */
export async function isNativeApp() {
  try {
    const { Capacitor } = await import("@capacitor/core");
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
