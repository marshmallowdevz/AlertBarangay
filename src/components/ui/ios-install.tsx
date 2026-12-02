"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Compass, Ellipsis, Share, SquarePlus, X } from "lucide-react";
import "./ios-install.css";

/*
 * "Add to Home Screen" guidance for iPhone / iPad only.
 *
 * iOS has no install prompt API, so people have to use Safari's Share menu themselves.
 * Android and computers never see any of this: they get the .apk offer instead
 * (apk-download.tsx), and the layout cancels Chrome's own install banner.
 */

type Lang = "en" | "fil" | "ceb";

/** Where the page is open on iOS: Safari, another browser (Chrome, Firefox, Edge), or an app's built-in browser. */
type IosBrowser = "safari" | "other" | "in-app";

const copy: Record<Lang, {
  button: string; title: string; intro: string; stepsTitle: string;
  openInSafari: string; share: Record<Exclude<IosBrowser, "in-app">, string>; add: string; confirm: string;
  done: string; bannerTitle: string; bannerText: string; show: string; dismiss: string; close: string;
}> = {
  en: {
    button: "Add to Home Screen",
    title: "Add AlertBarangay to your Home Screen",
    intro: "Open AlertBarangay from your Home Screen like an app: full screen, without the browser bars, and one tap away in an emergency.",
    stepsTitle: "How to add it",
    openInSafari: "Open this page in **Safari** first: tap **⋯** or the menu, then **Open in Safari** (or **Open in browser**).",
    share: {
      safari: "Tap the **Share** button in Safari's toolbar. If you only see **⋯**, tap it first, then **Share**.",
      other: "Tap the **Share** button in the address bar (or in the **⋯** menu).",
    },
    add: "Scroll down and tap **Add to Home Screen**. Don't see it? Tap **View More** or **Edit Actions** at the bottom of the list.",
    confirm: "Make sure **Open as Web App** is on (if shown), then tap **Add**.",
    done: "Then open AlertBarangay from its icon on your Home Screen.",
    bannerTitle: "Add AlertBarangay to your Home Screen",
    bannerText: "Open it full screen, like an app.",
    show: "Show me how",
    dismiss: "Dismiss",
    close: "Close",
  },
  fil: {
    button: "Idagdag sa Home Screen",
    title: "Idagdag ang AlertBarangay sa iyong Home Screen",
    intro: "Buksan ang AlertBarangay mula sa iyong Home Screen na parang app: buong screen, walang browser bar, at isang pindot lang kapag may emergency.",
    stepsTitle: "Paano idagdag",
    openInSafari: "Buksan muna ang page na ito sa **Safari**: pindutin ang **⋯** o ang menu, saka **Open in Safari** (o **Open in browser**).",
    share: {
      safari: "Pindutin ang **Share** button sa toolbar ng Safari. Kung **⋯** lang ang nakikita mo, pindutin muna ito, saka **Share**.",
      other: "Pindutin ang **Share** button sa address bar (o sa **⋯** menu).",
    },
    add: "Mag-scroll pababa at pindutin ang **Add to Home Screen**. Wala? Pindutin ang **View More** o **Edit Actions** sa ibaba ng listahan.",
    confirm: "Siguraduhing naka-on ang **Open as Web App** (kung mayroon), saka pindutin ang **Add**.",
    done: "Pagkatapos, buksan ang AlertBarangay mula sa icon nito sa iyong Home Screen.",
    bannerTitle: "Idagdag ang AlertBarangay sa Home Screen",
    bannerText: "Buksan ito nang buong screen, parang app.",
    show: "Ipakita kung paano",
    dismiss: "Isara",
    close: "Isara",
  },
  ceb: {
    button: "Idugang sa Home Screen",
    title: "Idugang ang AlertBarangay sa imong Home Screen",
    intro: "Ablihi ang AlertBarangay gikan sa imong Home Screen sama sa app: tibuok screen, walay browser bar, ug usa ra ka pindot kung adunay emergency.",
    stepsTitle: "Unsaon pagdugang",
    openInSafari: "Ablihi una kini nga page sa **Safari**: pinduta ang **⋯** o ang menu, unya **Open in Safari** (o **Open in browser**).",
    share: {
      safari: "Pinduta ang **Share** button sa toolbar sa Safari. Kung **⋯** ra ang makita, pinduta kini una, unya **Share**.",
      other: "Pinduta ang **Share** button sa address bar (o sa **⋯** menu).",
    },
    add: "Pag-scroll paubos ug pinduta ang **Add to Home Screen**. Wala makita? Pinduta ang **View More** o **Edit Actions** sa ubos sa lista.",
    confirm: "Siguroha nga naka-on ang **Open as Web App** (kung naa), unya pinduta ang **Add**.",
    done: "Human niana, ablihi ang AlertBarangay gikan sa icon niini sa imong Home Screen.",
    bannerTitle: "Idugang ang AlertBarangay sa Home Screen",
    bannerText: "Ablihi kini nga tibuok screen, sama sa app.",
    show: "Ipakita unsaon",
    dismiss: "Isira",
    close: "Isira",
  },
};

/** iPhone, iPod, or iPad (including iPadOS, which reports itself as a Mac in desktop mode). */
function isIosDevice() {
  const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (capacitor?.isNativePlatform?.()) return false;
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

/** Already opened from the Home Screen. */
function isStandalone() {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia("(display-mode: standalone)").matches;
}

function detectBrowser(): IosBrowser {
  const ua = navigator.userAgent;
  // Facebook, Messenger, Instagram, LINE, WeChat, TikTok: their built-in browsers can't add to the Home Screen.
  if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|MicroMessenger|musical_ly|BytedanceWebview/i.test(ua)) return "in-app";
  return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) ? "other" : "safari";
}

const noopSubscribe = () => () => {};
const offerSnapshot = () => isIosDevice() && !isStandalone();

/** True on iPhone/iPad when the site is open in a browser (not from the Home Screen). False during server rendering. */
export function useIosInstallOffer() {
  return useSyncExternalStore(noopSubscribe, offerSnapshot, () => false);
}

/** **bold** in the step text. */
const rich = (text: string) => text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
  part.startsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : part);

/** Bottom sheet with the Share → Add to Home Screen steps. */
export function IosInstallDialog({ open, onClose, lang = "en" }: { open: boolean; onClose: () => void; lang?: Lang }) {
  const text = copy[lang] ?? copy.en;
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const browser = useSyncExternalStore(noopSubscribe, detectBrowser, () => "safari" as IosBrowser);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); previous?.focus?.(); };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  const steps = [
    ...(browser === "in-app" ? [{ icon: <Compass size={18} />, text: text.openInSafari }] : []),
    { icon: browser === "other" ? <Ellipsis size={18} /> : <Share size={18} />, text: text.share[browser === "other" ? "other" : "safari"] },
    { icon: <SquarePlus size={18} />, text: text.add },
    { icon: <span className="ios-add-chip">Add</span>, text: text.confirm },
  ];
  return createPortal(<div className="ios-overlay" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="ios-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="ios-head">
        <span className="ios-icon" aria-hidden="true"><SquarePlus size={22} /></span>
        <h2 id={titleId}>{text.title}</h2>
        <button ref={closeRef} type="button" className="ios-close" onClick={onClose} aria-label={text.close}><X size={18} /></button>
      </header>
      <p className="ios-intro">{text.intro}</p>
      <h3 className="ios-steps-title">{text.stepsTitle}</h3>
      <ol className="ios-steps">
        {steps.map((step, index) => <li key={index}>
          <span className="ios-step-num" aria-hidden="true">{index + 1}</span>
          <span className="ios-step-text">{rich(step.text)}</span>
          <span className="ios-step-icon" aria-hidden="true">{step.icon}</span>
        </li>)}
      </ol>
      <p className="ios-note">{text.done}</p>
    </section>
  </div>, document.body);
}

/** Button that opens the steps. Renders nothing except in an iPhone/iPad browser. */
export function IosInstallButton({ lang = "en", className = "ios-button" }: { lang?: Lang; className?: string }) {
  const show = useIosInstallOffer();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (!show) return null;
  const text = copy[lang] ?? copy.en;
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}><SquarePlus size={16} aria-hidden="true" />{text.button}</button>
    <IosInstallDialog open={open} onClose={close} lang={lang} />
  </>;
}

const BANNER_KEY = "alertbarangay-ios-install-dismissed";
const readDismissed = () => { try { return localStorage.getItem(BANNER_KEY) === "1"; } catch { return false; } };

/** Compact, dismissible banner for iPhone/iPad browsers only. Once dismissed it stays hidden on this device. */
export function IosInstallBanner({ lang = "en" }: { lang?: Lang }) {
  const show = useIosInstallOffer();
  const storedDismissed = useSyncExternalStore(noopSubscribe, readDismissed, () => true);
  const [dismissed, setDismissed] = useState(false);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (!show || storedDismissed || dismissed) return null;
  const text = copy[lang] ?? copy.en;
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(BANNER_KEY, "1"); } catch { /* not remembered; fine */ }
  };
  return <>
    <aside className="ios-banner" aria-label={text.bannerTitle}>
      <span className="ios-icon small" aria-hidden="true"><SquarePlus size={18} /></span>
      <button type="button" className="ios-banner-main" onClick={() => setOpen(true)}>
        <strong>{text.bannerTitle}</strong>
        <span>{text.bannerText}</span>
      </button>
      <button type="button" className="ios-banner-get" onClick={() => setOpen(true)}><Share size={14} aria-hidden="true" />{text.show}</button>
      <button type="button" className="ios-banner-x" onClick={dismiss} aria-label={text.dismiss}><X size={16} /></button>
    </aside>
    <IosInstallDialog open={open} onClose={close} lang={lang} />
  </>;
}

export const iosInstallLabel = (lang: Lang = "en") => (copy[lang] ?? copy.en).button;
