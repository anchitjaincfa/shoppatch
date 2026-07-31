'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { TOOLTIP_TRIGGER_ATTR, useMounted } from './overlay';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  content: React.ReactNode;
  side?: TooltipSide;
  /** ms before showing on pointer hover. Keyboard focus shows immediately. */
  delay?: number;
  className?: string;
  /** Widen for explanatory copy (e.g. provenance definitions). */
  wide?: boolean;
  children: React.ReactElement;
}

interface Coords {
  top: number;
  left: number;
}

const GAP = 8;

/**
 * Hover + focus tooltip rendered into a portal so it is never clipped by a
 * table's overflow container. The trigger is linked with aria-describedby, so
 * the text is announced rather than merely drawn.
 */
export function Tooltip({
  content,
  side = 'top',
  delay = 120,
  className,
  wide,
  children,
}: TooltipProps) {
  const mounted = useMounted();
  const id = React.useId();
  const triggerRef = React.useRef<HTMLSpanElement | null>(null);
  const tipRef = React.useRef<HTMLDivElement | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = React.useState(false);
  const [coords, setCoords] = React.useState<Coords | null>(null);

  const place = React.useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;
    const t = trigger.getBoundingClientRect();
    const p = tip.getBoundingClientRect();
    let top = 0;
    let left = 0;
    if (side === 'top') {
      top = t.top - p.height - GAP;
      left = t.left + t.width / 2 - p.width / 2;
    } else if (side === 'bottom') {
      top = t.bottom + GAP;
      left = t.left + t.width / 2 - p.width / 2;
    } else if (side === 'left') {
      top = t.top + t.height / 2 - p.height / 2;
      left = t.left - p.width - GAP;
    } else {
      top = t.top + t.height / 2 - p.height / 2;
      left = t.right + GAP;
    }
    const pad = 8;
    left = Math.min(Math.max(pad, left), window.innerWidth - p.width - pad);
    top = Math.min(Math.max(pad, top), window.innerHeight - p.height - pad);
    setCoords({ top, left });
  }, [side]);

  React.useLayoutEffect(() => {
    if (!open) return;
    place();
    const onScrollOrResize = () => place();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, place]);

  React.useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  React.useEffect(() => () => clearTimer(), []);

  function clearTimer() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }

  function show(immediate = false) {
    clearTimer();
    if (immediate || delay <= 0) {
      setOpen(true);
      return;
    }
    timer.current = setTimeout(() => setOpen(true), delay);
  }

  function hide() {
    clearTimer();
    setOpen(false);
    setCoords(null);
  }

  const child = React.isValidElement(children)
    ? React.cloneElement(children as React.ReactElement<{ 'aria-describedby'?: string }>, {
        'aria-describedby': open ? id : undefined,
      })
    : children;

  return (
    <>
      <span
        ref={triggerRef}
        // Tells an opening dialog/drawer not to hand this its initial focus: the
        // tooltip would open immediately, over the panel it was meant to reveal.
        {...{ [TOOLTIP_TRIGGER_ATTR]: '' }}
        className="inline-flex max-w-full"
        onPointerEnter={(e) => {
          if (e.pointerType !== 'touch') show();
        }}
        onPointerLeave={hide}
        onFocus={() => show(true)}
        onBlur={hide}
      >
        {child}
      </span>
      {mounted && open
        ? createPortal(
            <div
              ref={tipRef}
              role="tooltip"
              id={id}
              style={{
                top: coords?.top ?? -9999,
                left: coords?.left ?? -9999,
                visibility: coords ? 'visible' : 'hidden',
              }}
              className={cn(
                'pointer-events-none fixed z-[60] animate-fade-in rounded-lg border border-line-strong bg-surface px-2.5 py-1.5',
                'text-xs leading-relaxed text-ink shadow-md',
                wide ? 'max-w-xs' : 'max-w-[16rem]',
                className
              )}
            >
              {content}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
