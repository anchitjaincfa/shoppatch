'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useMounted, useOverlay } from './overlay';

export type DrawerSide = 'right' | 'left';
export type DrawerWidth = 'sm' | 'md' | 'lg' | 'xl';

const WIDTHS: Record<DrawerWidth, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-xl',
  lg: 'sm:max-w-3xl',
  xl: 'sm:max-w-5xl',
};

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  side?: DrawerSide;
  width?: DrawerWidth;
  /** Right-aligned slot in the header, e.g. a ProvenanceBadge. */
  headerAside?: React.ReactNode;
  footer?: React.ReactNode;
  /**
   * Where focus should land on open. Without it, focus goes to the first
   * focusable in the panel (skipping tooltip triggers, which would open their
   * tooltip over the panel), and failing that the panel itself.
   */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Side sheet for trace inspectors — deep detail without losing the list behind it.
 * Full width on mobile, a bounded panel from the edge on larger screens.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  side = 'right',
  width = 'md',
  headerAside,
  footer,
  initialFocusRef,
  className,
  children,
}: DrawerProps) {
  const mounted = useMounted();
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const id = React.useId();

  useOverlay({ open, onClose, panelRef, initialFocusRef });

  if (!mounted || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-scrim backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        tabIndex={-1}
        className={cn(
          'absolute inset-y-0 flex w-full flex-col border-line bg-surface shadow-lg',
          WIDTHS[width],
          side === 'right'
            ? 'right-0 animate-slide-in-right border-l'
            : 'left-0 animate-slide-in-left border-r',
          className
        )}
      >
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id={`${id}-title`} className="truncate text-base font-semibold tracking-tight text-ink">
              {title}
            </h2>
            {description ? (
              <p id={`${id}-desc`} className="text-sm leading-relaxed text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
          {headerAside ? <div className="shrink-0 pt-0.5">{headerAside}</div> : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="-mr-1 -mt-1 shrink-0 rounded-md p-1.5 text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/60 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
