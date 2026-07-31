'use client';

import * as React from 'react';
import { Check, CheckCircle2, Copy, MinusCircle, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import type { ChangeKind } from '@/core/evals/diff';

/**
 * Monospace identifier with a copy affordance. Hashes and version ids are the things an
 * operator has to quote back into a support conversation, so they are always copyable and
 * always tabular — a hash that reflows between renders is a hash nobody trusts.
 */
export function HashChip({
  value,
  chars = 12,
  label,
  className,
}: {
  value: string;
  chars?: number;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = React.useState(false);
  const short = value.length > chars ? value.slice(0, chars) : value;

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable — the value is selectable anyway */
    }
  }

  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-md border border-line bg-surface-2 py-0.5 pl-1.5 pr-0.5 align-middle',
        className
      )}
    >
      <code className="tabular truncate font-mono text-[0.6875rem] leading-5 text-ink-muted">
        {short}
        {value.length > chars ? '…' : ''}
      </code>
      <button
        type="button"
        onClick={copy}
        title={value}
        aria-label={`Copy ${label ?? 'value'} ${value}`}
        className="shrink-0 rounded p-1 text-ink-subtle transition-colors hover:bg-surface-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
      >
        {copied ? (
          <Check aria-hidden="true" className="size-3 text-ok" />
        ) : (
          <Copy aria-hidden="true" className="size-3" />
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? 'Copied to clipboard' : ''}
      </span>
    </span>
  );
}

/** Pass / fail / not-run. Never colour alone: icon plus word, every time. */
export function PassPill({
  passed,
  size = 'sm',
}: {
  passed: boolean | null;
  size?: 'sm' | 'md';
}) {
  if (passed === null) {
    return (
      <Badge variant="outline" size={size} icon={<MinusCircle />}>
        Not run
      </Badge>
    );
  }
  return passed ? (
    <Badge variant="ok" size={size} icon={<CheckCircle2 />}>
      Pass
    </Badge>
  ) : (
    <Badge variant="danger" size={size} icon={<XCircle />}>
      Fail
    </Badge>
  );
}

const CHANGE_META: Record<
  ChangeKind,
  { label: string; variant: 'ok' | 'danger' | 'neutral' | 'outline' | 'warn'; hint: string }
> = {
  fixed: {
    label: 'Fixed',
    variant: 'ok',
    hint: 'Failed on the live version, passes on the candidate.',
  },
  regressed: {
    label: 'Regressed',
    variant: 'danger',
    hint: 'Passed on the live version, fails on the candidate. This blocks promotion.',
  },
  unchanged_pass: {
    label: 'Unchanged',
    variant: 'neutral',
    hint: 'Passed on both sides.',
  },
  unchanged_fail: {
    label: 'Still failing',
    variant: 'warn',
    hint: 'Failed on both sides. Not a regression — this patch did not address it.',
  },
  base_only: {
    label: 'Base only',
    variant: 'outline',
    hint: 'Ran on the live version only; there is no candidate result to compare.',
  },
  candidate_only: {
    label: 'Candidate only',
    variant: 'outline',
    hint: 'Ran on the candidate only; there is no live-version result to compare.',
  },
};

export function ChangeBadge({ change, size = 'sm' }: { change: ChangeKind; size?: 'sm' | 'md' }) {
  const meta = CHANGE_META[change];
  return (
    <Badge variant={meta.variant} size={size} title={meta.hint} dot>
      {meta.label}
    </Badge>
  );
}

export function changeHint(change: ChangeKind): string {
  return CHANGE_META[change].hint;
}

export function changeLabel(change: ChangeKind): string {
  return CHANGE_META[change].label;
}

/** Verbatim rendered output. Never re-wrapped, never summarised, never scored. */
export function RenderedText({
  text,
  muted,
  className,
}: {
  text: string | null;
  muted?: boolean;
  className?: string;
}) {
  if (text === null) {
    return (
      <p className={cn('text-[0.8125rem] italic text-ink-subtle', className)}>No reply produced.</p>
    );
  }
  return (
    <p
      className={cn(
        'whitespace-pre-wrap break-words text-[0.8125rem] leading-relaxed',
        muted ? 'text-ink-muted' : 'text-ink',
        className
      )}
    >
      {text.length === 0 ? <span className="italic text-ink-subtle">(empty reply)</span> : text}
    </p>
  );
}

/** Timestamps: one format everywhere, so two rows are always comparable at a glance. */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').replace(/\.\d+Z$/, 'Z');
}
