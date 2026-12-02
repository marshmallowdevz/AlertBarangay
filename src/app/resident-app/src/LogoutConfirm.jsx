import { useEffect, useRef, useState } from "react";
import { LoaderCircle, LogOut } from "lucide-react";

/**
 * "Log out" row that turns into an inline confirmation ("Log out of your account?"
 * with Cancel / Log out) instead of a browser confirm() dialog.
 *
 * - variant "menu": a row inside the header profile dropdown. Closing the dropdown
 *   unmounts this component, which resets the confirmation automatically.
 * - variant "row": the Log out row on the Profile page. Escape or a press outside
 *   cancels the confirmation.
 *
 * `onConfirm` signs out and returns a promise; if it rejects, the buttons re-enable
 * and a short error shows.
 */
export default function LogoutConfirm({ onConfirm, t, variant = "menu" }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const cancelRef = useRef(null);
  const mountedRef = useRef(true);
  const focusTriggerRef = useRef(false);

  useEffect(() => () => { mountedRef.current = false; }, []);

  // Moving focus between the two states keeps keyboard users in place.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (focusTriggerRef.current) {
      focusTriggerRef.current = false;
      triggerRef.current?.focus();
    }
  }, [confirming]);

  // Profile page: Escape or a press elsewhere cancels (the dropdown handles its own closing).
  useEffect(() => {
    if (variant !== "row" || !confirming || busy) return undefined;
    const cancelOnOutside = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setConfirming(false);
    };
    const cancelOnEscape = (event) => {
      if (event.key !== "Escape") return;
      focusTriggerRef.current = true;
      setConfirming(false);
    };
    document.addEventListener("pointerdown", cancelOnOutside);
    document.addEventListener("keydown", cancelOnEscape);
    return () => {
      document.removeEventListener("pointerdown", cancelOnOutside);
      document.removeEventListener("keydown", cancelOnEscape);
    };
  }, [variant, confirming, busy]);

  const cancel = () => {
    if (busy) return;
    focusTriggerRef.current = true;
    setFailed(false);
    setConfirming(false);
  };

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onConfirm();
      // On success the app swaps to the sign-in screen and this unmounts.
    } catch {
      if (mountedRef.current) setFailed(true);
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  return (
    <div ref={wrapRef} className={`logout-confirm logout-confirm--${variant} ${confirming ? "is-confirming" : ""}`}>
      {!confirming ? (
        <button
          ref={triggerRef}
          type="button"
          role={variant === "menu" ? "menuitem" : undefined}
          className={variant === "menu" ? "dropdown-row danger" : "profile-row danger"}
          onClick={() => { setFailed(false); setConfirming(true); }}
        >
          {variant === "menu"
            ? <><LogOut size={16} /> {t("Sign out")}</>
            : <><span className="profile-row-icon" aria-hidden="true"><LogOut size={18} /></span><span>{t("Sign out")}</span></>}
        </button>
      ) : (
        <div className="logout-confirm-panel" role="group" aria-labelledby={`logout-q-${variant}`} aria-busy={busy}>
          <p id={`logout-q-${variant}`} className="logout-confirm-question">
            {failed ? t("Couldn't sign out. Try again?") : t("Sign out of your account?")}
          </p>
          <div className="logout-confirm-actions">
            <button ref={cancelRef} type="button" className="logout-confirm-btn cancel" onClick={cancel} disabled={busy}>
              {t("Cancel")}
            </button>
            <button type="button" className="logout-confirm-btn confirm" onClick={() => void confirm()} disabled={busy}>
              {busy ? <LoaderCircle className="logout-confirm-spin" size={14} aria-hidden="true" /> : <LogOut size={14} aria-hidden="true" />}
              {busy ? t("Signing out…") : t("Sign out")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
