"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoadingButton } from "@/components/ui/loading-button";
import { dashboardForUser } from "@/lib/auth/dashboard-for-user";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { toast } from "@/lib/ui/toast";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { useI18n } from "@/lib/i18n/provider";
import Link from "next/link";
import { ApkDownloadButton } from "@/components/ui/apk-download";
import { IosInstallButton } from "@/components/ui/ios-install";
import { ShieldLogo } from "@/components/ui/shield-logo";
import type { MessageKey } from "@/lib/i18n/messages";
import "./login.css";

type Screen = "landing" | "auth";
type Mode = "sign-in" | "sign-up" | "reset";
type Message = { kind: "error" | "success"; text: string } | null;

// Requests that hang longer than this show a timeout message instead of spinning forever.
const AUTH_TIMEOUT_MS = 20_000;

class AuthTimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new AuthTimeoutError()), AUTH_TIMEOUT_MS);
    promise.then((value) => { window.clearTimeout(timer); resolve(value); }, (error) => { window.clearTimeout(timer); reject(error); });
  });
}

const noticeKeys: Record<string, MessageKey> = {
  role: "login.notice.role",
  signin: "login.notice.signin",
  unavailable: "login.notice.unavailable",
  confirmed: "login.notice.confirmed",
  link: "login.notice.link",
};
// Notices that are good news (shown in green), the rest are errors.
const successNotices = new Set(["signin", "confirmed"]);

function initialHash() {
  if (typeof window === "undefined") return "";
  return ["#signin", "#signup", "#reset"].includes(window.location.hash) ? window.location.hash : "";
}

function initialNotice() {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("notice");
}

function CardWaves() {
  return <svg className="card-waves" viewBox="0 0 460 150" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 55C80 15 130 102 230 62S370 12 460 50v100H0Z" />
    <path d="M0 85C90 35 150 122 250 82s150-48 210-12v80H0Z" />
    <path d="M0 112c85-38 155 36 245 11s155-43 215-15v42H0Z" />
  </svg>;
}

function PasswordField({ id, label, value, onChange, autoComplete, show, onToggle }: {
  id: string; label: string; value: string; onChange: (value: string) => void; autoComplete: string; show: boolean; onToggle: () => void;
}) {
  const { t } = useI18n();
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="password-wrap">
      <input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} minLength={8} required value={value} onChange={(e) => onChange(e.target.value)} />
      <button className="password-toggle" type="button" data-visible={show} aria-label={show ? t("login.hidePassword") : t("login.showPassword")} aria-pressed={show} onClick={onToggle}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" strokeWidth="1.7" /><circle cx="12" cy="12" r="2.7" stroke="currentColor" strokeWidth="1.7" /><path className="eye-slash" d="m3 3 18 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
    </div>
  </div>;
}

export default function LoginPage() {
  const router = useRouter();
  const { t, lang } = useI18n();
  const [checkingSession, setCheckingSession] = useState(true);
  // Read the #signin / #signup hash on first render. The first paint is the
  // "checking session" placeholder, so this cannot cause a hydration mismatch.
  const [screen, setScreen] = useState<Screen>(() => (initialHash() || initialNotice() ? "auth" : "landing"));
  const [mode, setMode] = useState<Mode>(() => (initialHash() === "#signup" ? "sign-up" : initialHash() === "#reset" ? "reset" : "sign-in"));
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  // Keeps the button in its loading state while the dashboard loads after sign-in.
  const [redirecting, setRedirecting] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  // Already signed in (or refreshing while signed in)? Go straight to the right dashboard.
  useEffect(() => {
    let active = true;
    const notice = initialNotice();

    async function resume() {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (active && notice) setMessage({ kind: successNotices.has(notice) ? "success" : "error", text: t(noticeKeys[notice] ?? noticeKeys.role) });
        return;
      }
      const result = await dashboardForUser(supabase, user.id);
      if (!active) return;
      if (result.ok && notice !== "role") {
        router.replace(result.destination);
        router.refresh();
        return;
      }
      // Signed in but a dashboard sent them back (no role or disabled): sign out cleanly.
      await supabase.auth.signOut();
      if (active) setMessage({ kind: "error", text: result.ok ? t(noticeKeys[notice!] ?? noticeKeys.role) : result.message });
    }

    resume()
      .catch(() => {
        if (!active) return;
        const text = t("login.err.session");
        setMessage({ kind: "error", text });
        toast.error(text);
      })
      .finally(() => { if (active) setCheckingSession(false); });
    return () => { active = false; };
    // Runs once on load; the message language is the one picked at that time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // Follow #signin / #signup / #reset links clicked while already on this page.
  useEffect(() => {
    const onHashChange = () => {
      const hash = initialHash();
      if (!hash) return;
      setScreen("auth");
      setMode(hash === "#signup" ? "sign-up" : hash === "#reset" ? "reset" : "sign-in");
      setMessage(null);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  function openAuth(nextMode: Mode) {
    setMode(nextMode); setScreen("auth"); setMessage(null);
    window.history.replaceState(null, "", nextMode === "sign-up" ? "#signup" : nextMode === "reset" ? "#reset" : "#signin");
  }

  function backToLanding() {
    setScreen("landing"); setMode("sign-in"); setMessage(null);
    window.history.replaceState(null, "", window.location.pathname);
  }

  function toggleMode() {
    openAuth(mode === "sign-in" ? "sign-up" : "sign-in");
    setPassword("");
    setConfirm(""); setShowConfirm(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const cleanEmail = email.trim();
    if (mode === "reset") {
      if (!cleanEmail) { setMessage({ kind: "error", text: t("login.err.enterEmail") }); return; }
    } else if (!cleanEmail || !password) { setMessage({ kind: "error", text: t("login.err.enterBoth") }); return; }

    const supabase = createSupabaseBrowserClient();
    setBusy(true);
    try {
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo: `${window.location.origin}/auth/reset` });
        // Same message either way, so this form cannot be used to discover which emails have accounts.
        if (error && error.status === 0) { setMessage({ kind: "error", text: t("login.err.unreachable") }); return; }
        setMessage({ kind: "success", text: t("login.ok.resetSent") });
        return;
      }
      if (mode === "sign-up") {
        if (fullName.trim().length < 2) { setMessage({ kind: "error", text: t("login.err.fullName") }); return; }
        if (password.length < 8) { setMessage({ kind: "error", text: t("login.err.passwordLength") }); return; }
        if (password !== confirm) { setMessage({ kind: "error", text: t("login.err.passwordMatch") }); return; }
        // Public sign-up only ever creates resident accounts. Only the name is
        // sent; the database trigger assigns role = 'resident' and ignores any
        // role a browser might try to smuggle into the sign-up metadata.
        const { data, error } = await withTimeout(supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: fullName.trim() }, emailRedirectTo: `${window.location.origin}/auth/callback` },
        }));
        if (error) {
          setMessage({ kind: "error", text: error.status === 0 ? t("login.err.unreachable") : error.message });
          return;
        }
        if (!data.session || !data.user) {
          setMessage({ kind: "success", text: t("login.ok.created") });
          setMode("sign-in"); setPassword(""); setConfirm("");
          return;
        }
        const result = await withTimeout(dashboardForUser(supabase, data.user.id));
        if (!result.ok || result.role !== "resident") {
          await supabase.auth.signOut();
          setMessage({ kind: "error", text: result.ok ? t("login.err.residentsOnly") : result.message });
          return;
        }
        toast.success(t("login.ok.welcome"));
        router.replace(result.destination);
        router.refresh();
        return;
      }

      const { data, error } = await withTimeout(supabase.auth.signInWithPassword({ email: cleanEmail, password }));
      if (error || !data.user) {
        const text = error?.status === 0
          ? t("login.err.unreachable")
          : error?.code === "user_banned"
            ? t("login.err.disabled")
            : error?.code === "email_not_confirmed"
              ? t("login.err.unconfirmed")
              : t("login.err.wrong");
        setMessage({ kind: "error", text });
        return;
      }
      const result = await withTimeout(dashboardForUser(supabase, data.user.id));
      if (!result.ok) {
        await supabase.auth.signOut();
        setMessage({ kind: "error", text: result.message });
        return;
      }
      setRedirecting(true);
      router.replace(result.destination);
      router.refresh();
    } catch (cause) {
      const text = cause instanceof AuthTimeoutError
        ? t("login.err.timeout")
        : typeof navigator !== "undefined" && navigator.onLine === false
          ? t("login.err.offline")
          : t("login.err.generic");
      setMessage({ kind: "error", text });
    } finally {
      setBusy(false);
    }
  }

  if (checkingSession) {
    return <main className="ab-login is-landing" aria-busy="true"><p className="sr-only">{t("login.checking")}</p></main>;
  }

  const signingUp = mode === "sign-up";
  const resetting = mode === "reset";
  const heading = signingUp ? t("login.heading.signUp") : resetting ? t("login.heading.reset") : t("login.heading.signIn");
  const eyebrow = signingUp ? t("login.eyebrow.signUp") : resetting ? t("login.eyebrow.reset") : "";
  const intro = signingUp ? t("login.intro.signUp") : resetting ? t("login.intro.reset") : "";

  return <main className={`ab-login ${screen === "auth" ? "is-auth" : "is-landing"}`} data-auth-mode={screen === "auth" ? mode : undefined}>
    <LanguageSwitcher className="login-lang" />
    <section className="landing-screen" aria-label="Welcome to Alert Barangay">
      <div className="landing-copy">
        <div className="landing-message">
          <h1>{t("login.landing.title1")}<br />{t("login.landing.title2")}</h1>
          <p>{t("login.landing.subtitle")}</p>
        </div>
        <div className="waves" aria-hidden="true"><span /><span /><span /></div>
      </div>
      <div className="landing-welcome-wrap">
        <section className="landing-welcome" aria-labelledby="welcome-title">
          <span className="welcome-mark" aria-hidden="true"><ShieldLogo /></span>
          <p className="welcome-brand">AlertBarangay</p>
          <h2 id="welcome-title">{t("login.welcome.title")}</h2>
          <div className="welcome-actions">
            <button className="welcome-button mobile-signup-cta" type="button" onClick={() => openAuth("sign-up")}>{t("login.welcome.signUp")}</button>
            <button className="welcome-button" type="button" onClick={() => openAuth("sign-in")}>{t("login.welcome.signIn")}</button>
            <ApkDownloadButton lang={lang} className="apk-button welcome-apk" />
            <IosInstallButton lang={lang} className="ios-button welcome-apk" />
          </div>
          <CardWaves />
        </section>
      </div>
    </section>

    <section className="sign-in-panel" aria-labelledby="form-title">
      <div className="form-wrap">
        <button className="auth-back" type="button" aria-label={t("login.back")} onClick={backToLanding}>&larr;</button>
        <span className="auth-mark" aria-hidden="true"><ShieldLogo /></span>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 id="form-title" tabIndex={-1}>{heading}</h1>
        {intro && <p className="intro">{intro}</p>}

        <form onSubmit={(event) => void submit(event)} noValidate>
          {signingUp && <div className="field">
            <label htmlFor="full-name">{t("login.fullName")}</label>
            <input id="full-name" type="text" placeholder="Juan Dela Cruz" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>}
          <div className="field">
            <label htmlFor="email">{t("login.email")}</label>
            <input id="email" type="email" placeholder="you@example.com" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          {!resetting && <PasswordField id="password" label={t("login.password")} value={password} onChange={setPassword} autoComplete={signingUp ? "new-password" : "current-password"} show={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
          {mode === "sign-in" && <button type="button" className="forgot-link" onClick={() => openAuth("reset")}>{t("login.forgot")}</button>}
          {signingUp && <PasswordField id="confirm-password" label={t("login.confirmPassword")} value={confirm} onChange={setConfirm} autoComplete="new-password" show={showConfirm} onToggle={() => setShowConfirm((v) => !v)} />}

          <LoadingButton
            className="submit"
            loading={busy || redirecting}
            loadingText={redirecting ? t("login.busy.redirect") : signingUp ? t("login.busy.signUp") : resetting ? t("login.busy.reset") : t("login.busy.signIn")}
          >
            {signingUp ? t("login.submit.signUp") : resetting ? t("login.submit.reset") : t("login.submit.signIn")} <span aria-hidden="true">&rarr;</span>
          </LoadingButton>
          <p className="form-message" role="status" aria-live="polite" data-kind={message?.kind} data-visible={message ? "true" : undefined}>{message?.text}</p>
        </form>

        <p className="mode-prompt">
          <span>{mode === "sign-in" ? t("login.prompt.newResident") : resetting ? t("login.prompt.remembered") : t("login.prompt.haveAccount")}</span>
          <button className="mode-toggle" type="button" onClick={toggleMode} disabled={busy}>{mode === "sign-in" ? t("login.toggle.create") : t("login.toggle.signIn")}</button>
        </p>
        {/* Public support page with the administrator's contact details. */}
        <Link href="/help" className="help-link">{t("login.needHelp")}</Link>
      </div>
      <CardWaves />
    </section>

    <aside className="hero-panel" aria-label="Alert Barangay">
      <div className="hero-content">
        <h2 className="hero-title">{t("login.landing.title1")}<br />{t("login.landing.title2")}</h2>
        <p className="hero-subtitle">{t("login.landing.subtitle")}</p>
      </div>
      <div className="waves" aria-hidden="true"><span /><span /><span /></div>
    </aside>
  </main>;
}
