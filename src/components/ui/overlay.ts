'use client';

import * as React from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Marks a wrapper whose focusable child reveals something on focus (a tooltip).
 * Auto-focusing one of those on open would cover the panel with a tooltip nobody
 * asked for, so they are never chosen as the DEFAULT initial target — they stay
 * fully reachable by Tab, and can still be chosen explicitly.
 */
export const TOOLTIP_TRIGGER_ATTR = 'data-tooltip-trigger';

/** Opt an element in as the initial focus target: `<input data-autofocus />`. */
export const AUTOFOCUS_ATTR = 'data-autofocus';

function focusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

/**
 * The element that should hold focus when the panel opens, in order:
 *   1. an explicitly marked element (`initialFocusRef`, or `[data-autofocus]`),
 *   2. the first focusable that does not pop a tooltip when it gains focus,
 *   3. the panel itself — which is why panels carry `tabIndex={-1}`.
 */
function initialTarget(
  panel: HTMLElement,
  explicit: HTMLElement | null | undefined
): HTMLElement {
  if (explicit && panel.contains(explicit)) return explicit;
  const marked = panel.querySelector<HTMLElement>(`[${AUTOFOCUS_ATTR}]`);
  if (marked) return marked;
  const items = focusable(panel);
  const quiet = items.find((el) => !el.closest(`[${TOOLTIP_TRIGGER_ATTR}]`));
  return quiet ?? panel;
}

/** True once the component has mounted on the client — gates createPortal. */
export function useMounted(): boolean {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  return mounted;
}

export interface OverlayOptions {
  open: boolean;
  onClose: () => void;
  panelRef: React.RefObject<HTMLElement | null>;
  /**
   * Where focus should land on open, when the component knows better than
   * "first focusable" — e.g. the field the person came here to fill in.
   */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Set false to allow Esc to bubble (rare). */
  closeOnEsc?: boolean;
  /** Set false for non-modal surfaces that should not lock the page. */
  lockScroll?: boolean;
}

/**
 * Modal overlay behaviour in one place: Escape to close, body scroll lock
 * (compensating for scrollbar width so the page does not jump), a Tab focus
 * trap, initial focus into the panel and focus restoration on close.
 *
 * Initial focus deliberately does NOT live in the same effect as the trap. The
 * panel is portalled and `useMounted` gates that portal, so a dialog that is
 * only mounted while it is open renders `null` on the very first commit — the
 * commit where an `[open]`-keyed effect would run. Focusing there focuses
 * nothing, and the effect never runs again because `open` never changes. So the
 * focus effect runs on every commit while open and settles the first time the
 * panel actually exists, one frame later so the browser has laid it out.
 */
export function useOverlay({
  open,
  onClose,
  panelRef,
  initialFocusRef,
  closeOnEsc = true,
  lockScroll = true,
}: OverlayOptions): void {
  const restoreTo = React.useRef<HTMLElement | null>(null);
  const focused = React.useRef(false);
  const frame = React.useRef<number | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPending = React.useCallback(() => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  // Kept in a ref so an inline `onClose={() => setOpen(false)}` — the normal way
  // to write one — cannot tear the trap down and rebuild it on every parent
  // render, which would yank focus back out of whatever the person was using.
  const onCloseRef = React.useRef(onClose);
  React.useEffect(() => {
    onCloseRef.current = onClose;
  });

  // ── Escape, the Tab trap, and restoration on close ────────────────────────
  React.useEffect(() => {
    if (!open) return;
    restoreTo.current = document.activeElement as HTMLElement | null;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && closeOnEsc) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const node = panelRef.current;
      if (!node) return;
      const items = focusable(node);
      if (items.length === 0) {
        e.preventDefault();
        node.focus({ preventScroll: true });
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || active === node)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (active && !node.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      cancelPending();
      focused.current = false;
      // Only take focus back if the overlay still had it. If something else has
      // moved focus on purpose (a toast, a newly revealed field), leave it there.
      const active = document.activeElement as HTMLElement | null;
      const held =
        active === null ||
        active === document.body ||
        (panelRef.current?.contains(active) ?? false);
      if (held) restoreTo.current?.focus?.({ preventScroll: true });
    };
  }, [open, panelRef, closeOnEsc, cancelPending]);

  // ── initial focus, once, as soon as there is a panel to put it in ─────────
  // No dependency array on purpose: see the note above the hook.
  React.useEffect(() => {
    if (!open || focused.current) return;
    const panel = panelRef.current;
    if (!panel) return; // portal not committed yet — a later commit will do it.
    focused.current = true;

    const settle = () => {
      cancelPending();
      const node = panelRef.current;
      if (!node) return;
      const target = initialTarget(node, initialFocusRef?.current);
      if (target === node && !node.hasAttribute('tabindex')) node.tabIndex = -1;
      target.focus({ preventScroll: true });
    };

    // A frame so the panel is painted and laid out first, and a short timer
    // behind it because rAF never fires while the tab is in the background —
    // without the timer an overlay opened there would keep focus outside.
    frame.current = requestAnimationFrame(settle);
    timer.current = setTimeout(settle, 60);
  });
}
