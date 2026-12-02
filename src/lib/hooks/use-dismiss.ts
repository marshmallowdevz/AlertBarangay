"use client";

import { useEffect, useRef, type MouseEvent, type RefObject } from "react";

type ElementRef = RefObject<HTMLElement | null>;

/** Keeps the newest callback without re-subscribing listeners on every render. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => { ref.current = value; });
  return ref;
}

/**
 * Closes an open popover or dropdown on a pointer press outside `containers`, or on Escape.
 *
 * Put the trigger button inside a container: pressing it then counts as inside, so its own
 * onClick toggle is the only thing that runs (no close-then-reopen race). On Escape, focus
 * returns to the trigger (the container's first `[aria-expanded]` element) if focus was inside.
 */
export function usePopoverDismiss(open: boolean, onDismiss: () => void, containers: ElementRef | ElementRef[]) {
  const dismiss = useLatest(onDismiss);
  const refs = useLatest(Array.isArray(containers) ? containers : [containers]);

  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) => target instanceof Node && refs.current.some((ref) => ref.current?.contains(target));

    const onPointerDown = (event: PointerEvent) => {
      if (!inside(event.target)) dismiss.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const focusWasInside = inside(document.activeElement);
      const trigger = refs.current.map((ref) => ref.current?.querySelector<HTMLElement>("[aria-expanded]")).find(Boolean);
      dismiss.current();
      if (focusWasInside) trigger?.focus();
    };

    // Capture phase, so a press is seen even if a child stops propagation.
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, dismiss, refs]);
}

/**
 * Escape and backdrop dismissal for a modal dialog. Both are ignored while `busy`
 * (for example during a form submission). Spread the returned props on the backdrop.
 */
export function useModalDismiss(open: boolean, onClose: () => void, { busy = false }: { busy?: boolean } = {}) {
  const close = useLatest(onClose);
  const isBusy = useLatest(busy);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // An Escape already handled inside the dialog (e.g. by a menu) doesn't also close it.
      if (event.key !== "Escape" || event.defaultPrevented || isBusy.current) return;
      close.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close, isBusy]);

  return {
    // Mouse down, not click: a text selection dragged from inside the dialog onto the backdrop must not close it.
    onMouseDown: (event: MouseEvent<HTMLElement>) => {
      if (event.target === event.currentTarget && !isBusy.current) close.current();
    },
  };
}
