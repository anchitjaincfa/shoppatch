'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useMounted, useOverlay } from './overlay';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl';

const SIZES: Record<DialogSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  size?: DialogSize;
  /** Rendered in a bordered footer, right-aligned. */
  footer?: React.ReactNode;
  /** Set false to force an explicit action (destructive confirmations). */
  dismissOnBackdrop?: boolean;
  showClose?: boolean;
  /**
   * Where focus should land on open. Without it, focus goes to the first
   * focusable in the panel (the close button, usually) — never behind it.
   */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  children?: React.ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  size = 'md',
  footer,
  dismissOnBackdrop = true,
  showClose = true,
  initialFocusRef,
  className,
  children,
}: DialogProps) {
  const mounted = useMounted();
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const id = React.useId();

  useOverlay({ open, onClose, panelRef, initialFocusRef });

  if (!mounted || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto p-0 sm:items-center sm:p-6">
      <div
        aria-hidden="true"
        onClick={dismissOnBackdrop ? onClose : undefined}
        className="fixed inset-0 animate-fade-in bg-scrim backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex w-full flex-col rounded-t-2xl border border-line bg-surface shadow-lg',
          'max-h-[92dvh] animate-scale-in sm:rounded-2xl',
          SIZES[size],
          className
        )}
      >
        <div className="flex items-start gap-4 border-b border-line px-5 py-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={`${id}-title`} className="text-base font-semibold tracking-tight text-ink">
              {title}
            </h2>
            {description ? (
              <p id={`${id}-desc`} className="text-sm leading-relaxed text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
          {showClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="-mr-1 -mt-1 ml-auto shrink-0 rounded-md p-1.5 text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          ) : null}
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
