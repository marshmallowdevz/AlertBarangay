"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { LoaderCircle, LogOut } from "lucide-react";
import { usePopoverDismiss } from "@/lib/hooks/use-dismiss";
import "./profile-menu.css";

export type ProfileMenuAction = {
  id: string;
  label: string;
  icon: ReactNode;
  /** Renders a link (Next.js navigation) instead of a button. */
  href?: string;
  onSelect?: () => void;
};

export type ProfileMenuLabels = {
  signOut: string;
  question: string;
  cancel: string;
  signingOut: string;
  failed: string;
  openMenu: string;
};

const defaultLabels: ProfileMenuLabels = {
  signOut: "Sign out",
  question: "Sign out of your account?",
  cancel: "Cancel",
  signingOut: "Signing out…",
  failed: "Couldn't sign out. Try again?",
  openMenu: "Open profile menu",
};

const initialsOf = (name: string) =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";

export type ProfileMenuProps = {
  name: string;
  email: string;
  avatarUrl?: string;
  /** Content of the trigger button (each portal keeps its own trigger look). */
  trigger: ReactNode;
  triggerClassName?: string;
  actions: ProfileMenuAction[];
  /** Signs out. Reject to show an error and let the user retry. */
  onSignOut?: () => Promise<void>;
  labels?: Partial<ProfileMenuLabels>;
  /** Optional control, for headers that keep only one popover open at a time. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Shared top-right profile menu for the Resident, Official and Admin portals: a card
 * with the user's avatar, name and email, the portal's actions, and a red "Sign out"
 * that confirms inline (no browser confirm()). Closing the menu (outside press or
 * Escape) resets the confirmation.
 */
export function ProfileMenu({
  name, email, avatarUrl, trigger, triggerClassName = "", actions, onSignOut, labels: labelOverrides,
  open: controlledOpen, onOpenChange,
}: ProfileMenuProps) {
  const labels = { ...defaultLabels, ...labelOverrides };
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const signOutRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const mounted = useRef(true);
  const menuId = useId();
  const questionId = useId();

  useEffect(() => () => { mounted.current = false; }, []);

  const setOpen = (next: boolean) => {
    if (!next) { setConfirming(false); setFailed(false); }
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  // A parent that closes the menu (controlled mode) also resets the confirmation.
  const [seenOpen, setSeenOpen] = useState(open);
  if (seenOpen !== open) {
    setSeenOpen(open);
    if (!open) { setConfirming(false); setFailed(false); }
  }

  usePopoverDismiss(open, () => setOpen(false), wrapRef);

  // Keep keyboard focus on the row that changed.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (restoreFocus.current) { restoreFocus.current = false; signOutRef.current?.focus(); }
  }, [confirming]);

  const cancel = () => {
    if (busy) return;
    restoreFocus.current = true;
    setFailed(false);
    setConfirming(false);
  };

  const confirm = async () => {
    if (busy || !onSignOut) return;
    setBusy(true);
    setFailed(false);
    try {
      await onSignOut();
      if (mounted.current) setOpen(false);
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const avatar = avatarUrl ? <img src={avatarUrl} alt="" /> : <span>{initialsOf(name)}</span>;

  return <div className="pm-wrap" ref={wrapRef}>
    <button
      type="button"
      className={triggerClassName}
      aria-label={labels.openMenu}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      onClick={() => setOpen(!open)}
    >
      {trigger}
    </button>

    {open && <div id={menuId} className="pm-card" role="menu" aria-label={name || "Profile"}>
      <div className="pm-head">
        <span className="pm-avatar" aria-hidden="true">{avatar}</span>
        <span className="pm-id">
          <strong title={name}>{name}</strong>
          {email && <small title={email}>{email}</small>}
        </span>
      </div>

      <div className="pm-actions">
        {actions.map((action) => action.href
          ? <Link key={action.id} href={action.href} role="menuitem" className="pm-item" onClick={() => { action.onSelect?.(); setOpen(false); }}>{action.icon}<span>{action.label}</span></Link>
          : <button key={action.id} type="button" role="menuitem" className="pm-item" onClick={() => { setOpen(false); action.onSelect?.(); }}>{action.icon}<span>{action.label}</span></button>)}

        {onSignOut && (!confirming
          ? <button ref={signOutRef} type="button" role="menuitem" className="pm-item danger" onClick={() => { setFailed(false); setConfirming(true); }}>
            <LogOut size={16} aria-hidden="true" /><span>{labels.signOut}</span>
          </button>
          : <div className="pm-confirm" role="group" aria-labelledby={questionId} aria-busy={busy}>
            <p id={questionId}>{failed ? labels.failed : labels.question}</p>
            <div className="pm-confirm-actions">
              <button ref={cancelRef} type="button" className="pm-btn cancel" onClick={cancel} disabled={busy}>{labels.cancel}</button>
              <button type="button" className="pm-btn confirm" onClick={() => void confirm()} disabled={busy}>
                {busy && <LoaderCircle className="pm-spin" size={14} aria-hidden="true" />}
                {busy ? labels.signingOut : labels.signOut}
              </button>
            </div>
          </div>)}
      </div>
    </div>}
  </div>;
}
