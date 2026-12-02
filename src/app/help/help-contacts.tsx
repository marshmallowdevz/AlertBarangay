"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Mail, Phone, ShieldAlert } from "lucide-react";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { useI18n } from "@/lib/i18n/provider";
import { SUPPORT_EMAIL, SUPPORT_PHONE, supportMailto, supportTel } from "@/lib/support-contact";

function Waves() {
  return <svg className="help-waves" viewBox="0 0 460 150" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 55C80 15 130 102 230 62S370 12 460 50v100H0Z" />
    <path d="M0 85C90 35 150 122 250 82s150-48 210-12v80H0Z" />
    <path d="M0 112c85-38 155 36 245 11s155-43 215-15v42H0Z" />
  </svg>;
}

/** Copies text with the Clipboard API, falling back to a hidden textarea (older Android WebViews). */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

function ContactCard({ icon, label, value, action, href, copyLabel }: {
  icon: ReactNode; label: string; value: string; action: string; href: string; copyLabel: string;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(value);
    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 1800);
  };

  return <div className="help-card">
    <a className="help-card-main" href={href}>
      <span className="help-card-icon" aria-hidden="true">{icon}</span>
      <span className="help-card-text">
        <span className="help-card-label">{label}</span>
        <span className="help-card-value">{value}</span>
        <span className="help-card-action">{action}</span>
      </span>
    </a>
    <button type="button" className={`help-copy ${state}`} onClick={() => void copy()} aria-label={state === "idle" ? copyLabel : undefined}>
      {state === "copied" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      <span aria-live="polite">{state === "copied" ? t("help.copied") : state === "failed" ? t("help.copyFailed") : t("help.copy")}</span>
    </button>
  </div>;
}

export function HelpContacts() {
  const { t } = useI18n();
  return <main className="ab-help">
    <LanguageSwitcher className="help-lang" />
    <section className="help-shell" aria-labelledby="help-title">
      <Link href="/login#signin" className="help-back"><ArrowLeft size={17} aria-hidden="true" /> {t("help.back")}</Link>

      <div className="help-panel">
        <header className="help-header">
          <span className="help-mark" aria-hidden="true"><Mail size={24} /></span>
          <h1 id="help-title">{t("help.title")}</h1>
          <p>{t("help.subtitle")}</p>
        </header>

        <div className="help-cards">
          <ContactCard
            icon={<Mail size={20} />}
            label={t("help.email.label")}
            value={SUPPORT_EMAIL}
            action={t("help.email.action")}
            href={supportMailto()}
            copyLabel={t("help.copyEmail")}
          />
          <ContactCard
            icon={<Phone size={20} />}
            label={t("help.phone.label")}
            value={SUPPORT_PHONE}
            action={t("help.phone.action")}
            href={supportTel()}
            copyLabel={t("help.copyPhone")}
          />
        </div>

        <p className="help-emergency"><ShieldAlert size={16} aria-hidden="true" />{t("help.emergency")}</p>
        <Waves />
      </div>
    </section>
  </main>;
}
