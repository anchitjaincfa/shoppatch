'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';

/**
 * Shared chrome for the inspector: named groups with generous separation, and a monospace
 * treatment for anything an engineer would want to compare by eye down a column.
 */

export interface TraceGroupProps {
  title: string;
  /** The one-line reason this group exists. Kept short; the rows carry the detail. */
  hint?: React.ReactNode;
  aside?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}

export function TraceGroup({ title, hint, aside, icon, children, id }: TraceGroupProps) {
  return (
    <section id={id} className="flex min-w-0 flex-col gap-3 border-t border-line pt-6 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="flex items-center gap-2 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
            {icon ? (
              <span aria-hidden="true" className="text-ink-subtle [&>svg]:size-3.5">
                {icon}
              </span>
            ) : null}
            {title}
          </h3>
          {hint ? <p className="text-xs leading-relaxed text-ink-muted">{hint}</p> : null}
        </div>
        {aside ? <div className="shrink-0">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Inline monospace token — ids, keys, hashes, cues. */
export function Mono({
  children,
  className,
  title,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'rounded border border-line bg-surface-2 px-1 py-px font-mono text-[0.6875rem] leading-[1.5] text-ink-muted',
        className
      )}
    >
      {children}
    </span>
  );
}

/** Right-aligned tabular number. Always the same glyph width down a column. */
export function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('tabular font-mono text-xs text-ink', className)}>{children}</span>
  );
}

/** A short empty note that keeps a group visible even when it has nothing in it. */
export function TraceEmpty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-line px-3 py-2.5 text-xs leading-relaxed text-ink-subtle">
      {children}
    </p>
  );
}

export interface ScoreBarProps {
  score: number;
  /** Shared across every row so bars are comparable. */
  domainMax: number;
  threshold: number;
  tone: 'selected' | 'eligible' | 'rejected';
  label: string;
}

const TONE_FILL: Record<ScoreBarProps['tone'], string> = {
  selected: 'bg-accent',
  eligible: 'bg-neutral',
  rejected: 'bg-danger/55',
};

/**
 * One candidate's BM25 score drawn against the answer threshold. The dashed rule is the
 * threshold, identically placed on every row, so "cleared it / did not" is readable without
 * doing arithmetic.
 */
export function ScoreBar({ score, domainMax, threshold, tone, label }: ScoreBarProps) {
  const max = domainMax > 0 ? domainMax : 1;
  const width = Math.max(0, Math.min(100, (score / max) * 100));
  const mark = Math.max(0, Math.min(100, (threshold / max) * 100));
  return (
    <span
      role="img"
      aria-label={label}
      className="relative block h-2 w-full min-w-[3.5rem] overflow-hidden rounded-full bg-surface-3"
    >
      <span
        aria-hidden="true"
        className={cn('absolute inset-y-0 left-0 rounded-full', TONE_FILL[tone])}
        style={{ width: `${width}%` }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-y-[-2px] w-px bg-ink-subtle"
        style={{ left: `${mark}%` }}
      />
    </span>
  );
}
