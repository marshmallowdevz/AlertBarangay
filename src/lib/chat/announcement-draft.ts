/**
 * Hands an AI-drafted announcement to the admin "New announcement" form.
 * The assistant is told to format drafts as:
 *
 *   **Title:** Short title
 *
 *   Body…
 */
export type AnnouncementDraft = { title: string; body: string };

const TITLE_LINE = /^[ \t]*(?:\*\*|__)?Title:?(?:\*\*|__)?:?[ \t]*(.+)$/im;

/** Extracts a draft from an assistant reply, or null when the reply isn't one. */
export function parseAnnouncementDraft(text: string): AnnouncementDraft | null {
  const match = TITLE_LINE.exec(text);
  if (!match || match.index === undefined) return null;
  const title = match[1].replace(/\*\*|__/g, "").replace(/^["']|["']$/g, "").trim().slice(0, 180);
  const body = text.slice(match.index + match[0].length)
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^[ \t]*[-*][ \t]+/gm, "• ")
    .trim()
    .slice(0, 10_000);
  return title && body ? { title, body } : null;
}

const EVENT = "alertbarangay:announcement-draft";
let pending: AnnouncementDraft | null = null;

/** Queues a draft for the announcements page (survives client-side navigation). */
export function queueAnnouncementDraft(draft: AnnouncementDraft) {
  pending = draft;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** The queued draft, without clearing it (safe in render/state initialisers). */
export const peekAnnouncementDraft = () => pending;

/** Returns the queued draft once, then clears it. */
export function takeAnnouncementDraft() {
  const draft = pending;
  pending = null;
  return draft;
}

export function subscribeAnnouncementDrafts(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
