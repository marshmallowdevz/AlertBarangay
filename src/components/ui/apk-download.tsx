"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Download, Smartphone, X } from "lucide-react";
import "./apk-download.css";

/** Where the APK is served. Default: public/downloads/AlertBarangay.apk (see public/downloads/README.md). */
export const APK_DOWNLOAD_URL = process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL?.trim() || "/downloads/AlertBarangay.apk";

type Lang = "en" | "fil" | "ceb";
const copy: Record<Lang, {
  button: string; title: string; intro: string; download: string; stepsTitle: string; steps: string[];
  note: string; unavailable: string; bannerTitle: string; bannerText: string; dismiss: string; close: string;
}> = {
  en: {
    button: "Download Android App (.apk)",
    title: "Get the AlertBarangay Android app",
    intro: "Install AlertBarangay on your Android phone for faster reporting, with the app on your home screen.",
    download: "Download .apk",
    stepsTitle: "How to install",
    steps: [
      "Tap **Download .apk** and wait for the download to finish.",
      "Open the downloaded **AlertBarangay.apk** from your notifications or the Files / Downloads app.",
      "If Android says installs from this source aren't allowed, tap **Settings** and turn on **Allow from this source** (on older phones: **Settings > Security > Unknown sources**).",
      "Go back and tap **Install**, then **Open**. Sign in with your usual account.",
    ],
    note: "The app is safe to install: it opens the same AlertBarangay website you're using now. You can turn \"Allow from this source\" off again after installing.",
    unavailable: "The Android app isn't available for download yet. Please check back later.",
    bannerTitle: "AlertBarangay for Android",
    bannerText: "Get the app for faster emergency reporting.",
    dismiss: "Dismiss",
    close: "Close",
  },
  fil: {
    button: "I-download ang Android App (.apk)",
    title: "Kunin ang AlertBarangay Android app",
    intro: "I-install ang AlertBarangay sa iyong Android phone para mas mabilis mag-ulat, at nasa home screen mo ang app.",
    download: "I-download ang .apk",
    stepsTitle: "Paano i-install",
    steps: [
      "Pindutin ang **I-download ang .apk** at hintaying matapos ang download.",
      "Buksan ang **AlertBarangay.apk** mula sa notifications o sa Files / Downloads app.",
      "Kung sabihin ng Android na hindi pinapayagan ang install mula rito, pindutin ang **Settings** at i-on ang **Allow from this source** (sa lumang phone: **Settings > Security > Unknown sources**).",
      "Bumalik at pindutin ang **Install**, saka **Open**. Mag-sign in gamit ang iyong account.",
    ],
    note: "Ligtas itong i-install: binubuksan nito ang parehong AlertBarangay website na gamit mo ngayon. Maaari mong i-off muli ang \"Allow from this source\" pagkatapos mag-install.",
    unavailable: "Wala pang Android app na mada-download. Pakisubukan muli mamaya.",
    bannerTitle: "AlertBarangay para sa Android",
    bannerText: "Kunin ang app para sa mas mabilis na pag-uulat.",
    dismiss: "Isara",
    close: "Isara",
  },
  ceb: {
    button: "I-download ang Android App (.apk)",
    title: "Kuhaa ang AlertBarangay Android app",
    intro: "I-install ang AlertBarangay sa imong Android phone aron mas paspas ang pag-report, ug naa sa home screen ang app.",
    download: "I-download ang .apk",
    stepsTitle: "Unsaon pag-install",
    steps: [
      "Pinduta ang **I-download ang .apk** ug hulata nga mahuman ang download.",
      "Ablihi ang **AlertBarangay.apk** gikan sa notifications o sa Files / Downloads app.",
      "Kung moingon ang Android nga dili tugotan ang install gikan niini, pinduta ang **Settings** ug i-on ang **Allow from this source** (sa daan nga phone: **Settings > Security > Unknown sources**).",
      "Balik ug pinduta ang **Install**, unya **Open**. Mag-sign in sa imong account.",
    ],
    note: "Luwas kini i-install: gibuksan niini ang parehas nga AlertBarangay website nga imong gigamit karon. Mahimo nimong i-off pag-usab ang \"Allow from this source\" human sa pag-install.",
    unavailable: "Wala pay Android app nga ma-download. Palihug balik sunod.",
    bannerTitle: "AlertBarangay para sa Android",
    bannerText: "Kuhaa ang app para paspas nga pag-report.",
    dismiss: "Isira",
    close: "Isira",
  },
};

type Platform = "unknown" | "native" | "ios" | "android" | "other";

function detectPlatform(): Platform {
  const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (capacitor?.isNativePlatform?.()) return "native";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/i.test(ua) ? "android" : "other";
}
const noopSubscribe = () => () => {};

/** The current platform ("unknown" during server rendering). */
export function usePlatform(): Platform {
  return useSyncExternalStore(noopSubscribe, detectPlatform, () => "unknown");
}

/** Offer the APK in browsers on Android and computers; not inside the app or on iPhone/iPad. */
export function useApkOffer() {
  const platform = usePlatform();
  return { show: platform === "android" || platform === "other", platform };
}

/** **bold** in the step text. */
const rich = (text: string) => text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
  part.startsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : part);

export function ApkInstallDialog({ open, onClose, lang = "en" }: { open: boolean; onClose: () => void; lang?: Lang }) {
  const text = copy[lang] ?? copy.en;
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    // Same-site file: check it has been uploaded, so we can say so instead of a 404 download.
    let active = true;
    const url = new URL(APK_DOWNLOAD_URL, window.location.href);
    if (url.origin === window.location.origin) {
      fetch(url, { method: "HEAD", cache: "no-store" })
        .then((response) => { if (active) setAvailable(response.ok); })
        .catch(() => { if (active) setAvailable(true); });
    }
    return () => { active = false; document.removeEventListener("keydown", onKey); previous?.focus?.(); };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(<div className="apk-overlay" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="apk-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="apk-head">
        <span className="apk-icon" aria-hidden="true"><Smartphone size={22} /></span>
        <h2 id={titleId}>{text.title}</h2>
        <button ref={closeRef} type="button" className="apk-close" onClick={onClose} aria-label={text.close}><X size={18} /></button>
      </header>
      <p className="apk-intro">{text.intro}</p>
      {available === false
        ? <p className="apk-unavailable" role="status">{text.unavailable}</p>
        : <a className="apk-primary" href={APK_DOWNLOAD_URL} download="AlertBarangay.apk" rel="noopener"><Download size={18} aria-hidden="true" />{text.download}</a>}
      <h3 className="apk-steps-title">{text.stepsTitle}</h3>
      <ol className="apk-steps">{text.steps.map((step, index) => <li key={index}>{rich(step)}</li>)}</ol>
      <p className="apk-note">{text.note}</p>
    </section>
  </div>, document.body);
}

/** Button that opens the install dialog. Renders nothing inside the app or on iOS. */
export function ApkDownloadButton({ lang = "en", className = "apk-button" }: { lang?: Lang; className?: string }) {
  const { show } = useApkOffer();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (!show) return null;
  const text = copy[lang] ?? copy.en;
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}><Download size={16} aria-hidden="true" />{text.button}</button>
    <ApkInstallDialog open={open} onClose={close} lang={lang} />
  </>;
}

const BANNER_KEY = "alertbarangay-apk-banner-dismissed";
const readDismissed = () => { try { return localStorage.getItem(BANNER_KEY) === "1"; } catch { return false; } };

/** Compact, dismissible banner for Android phone browsers only. */
export function ApkBanner({ lang = "en" }: { lang?: Lang }) {
  const { platform } = useApkOffer();
  const storedDismissed = useSyncExternalStore(noopSubscribe, readDismissed, () => true);
  const [dismissed, setDismissed] = useState(false);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (platform !== "android" || storedDismissed || dismissed) return null;
  const text = copy[lang] ?? copy.en;
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(BANNER_KEY, "1"); } catch { /* not remembered; fine */ }
  };
  return <>
    <aside className="apk-banner" aria-label={text.bannerTitle}>
      <span className="apk-icon small" aria-hidden="true"><Smartphone size={18} /></span>
      <button type="button" className="apk-banner-main" onClick={() => setOpen(true)}>
        <strong>{text.bannerTitle}</strong>
        <span>{text.bannerText}</span>
      </button>
      <button type="button" className="apk-banner-get" onClick={() => setOpen(true)}><Download size={15} aria-hidden="true" />.apk</button>
      <button type="button" className="apk-banner-x" onClick={dismiss} aria-label={text.dismiss}><X size={16} /></button>
    </aside>
    <ApkInstallDialog open={open} onClose={close} lang={lang} />
  </>;
}

export const apkLabel = (lang: Lang = "en") => (copy[lang] ?? copy.en).button;
