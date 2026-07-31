'use client';

/**
 * Vocabulary shared by the release console (and borrowed by the Overview strip, which
 * summarises the same state — one deployment posture must never be drawn two ways).
 *
 * Everything here is a *label*. Nothing in this file decides anything.
 */

import * as React from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import type { DeploymentCommandKind, DeploymentPosture } from '@/core/types';
import { formatBps } from '@/lib/workspace/format';

/**
 * Monospace identifier with a copy affordance. A version id or a manifest hash is the thing
 * an operator quotes back into a support conversation, so it is always copyable, always
 * tabular, and never reflows between renders.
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
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable — the value is still selectable and in the title attribute */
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

/**
 * The deployment posture, as a word. The three states are structurally exclusive in the
 * domain (see `DeploymentPosture`), so exactly one badge is ever correct.
 */
export function PostureBadge({
  posture,
  size = 'md',
}: {
  posture: DeploymentPosture;
  size?: 'sm' | 'md';
}) {
  if (posture.state === 'stable') {
    return (
      <Badge variant="ok" size={size} dot>
        Stable
      </Badge>
    );
  }
  if (posture.state === 'previewing') {
    return (
      <Badge variant="accent" size={size} dot>
        Previewing a candidate
      </Badge>
    );
  }
  return (
    <Badge variant="warn" size={size} dot className="tabular">
      Staged · {formatBps(posture.canaryBps)} canary
    </Badge>
  );
}

export function postureSentence(posture: DeploymentPosture): string {
  switch (posture.state) {
    case 'stable':
      return 'Every new conversation starts on the live version. There is no candidate attached.';
    case 'previewing':
      return 'A candidate is attached for preview. Only conversations you deliberately open against the candidate use it; nothing else changed.';
    case 'staged':
      return `A candidate is staged with a ${formatBps(posture.canaryBps)} allocation recorded on the deployment. This demo routes no shopper traffic, so the allocation is a stored intent, not observed exposure.`;
  }
}

const COMMAND_META: Record<
  DeploymentCommandKind,
  { label: string; variant: BadgeVariant; sentence: string }
> = {
  preview: {
    label: 'Preview',
    variant: 'accent',
    sentence: 'Attached a candidate for preview. The live version did not change.',
  },
  stage: {
    label: 'Stage',
    variant: 'warn',
    sentence: 'Recorded a canary allocation for the candidate. The live version did not change.',
  },
  promote: {
    label: 'Promote',
    variant: 'ok',
    sentence: 'Moved the primary pointer to the candidate after preflight and a generation compare-and-swap.',
  },
  rollback: {
    label: 'Rollback',
    variant: 'danger',
    sentence: 'Moved the primary pointer to an earlier immutable version. A new forward transition — nothing was rewritten.',
  },
  clear_candidate: {
    label: 'Clear candidate',
    variant: 'neutral',
    sentence: 'Detached the candidate and returned the deployment to a stable posture.',
  },
};

export function CommandBadge({
  command,
  size = 'sm',
}: {
  command: DeploymentCommandKind;
  size?: 'sm' | 'md';
}) {
  const meta = COMMAND_META[command];
  return (
    <Badge variant={meta.variant} size={size} dot title={meta.sentence}>
      {meta.label}
    </Badge>
  );
}

export function commandSentence(command: DeploymentCommandKind): string {
  return COMMAND_META[command].sentence;
}

/**
 * `SectionCard` truncates its heading so a long title cannot push the header out of shape.
 * That is right at desktop widths and wrong at 320px, where a title beside a provenance badge
 * has ~170px and ellipses away. A wrapping child overrides the nowrap without touching the
 * shared primitive: the text wraps to a second line instead of disappearing.
 */
export function WrappingTitle({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-normal">{children}</span>;
}

/**
 * The seeding state, rendered as what it is.
 *
 * `status.phase === 'seeding'` carries a written detail string — the bootstrapper reports the
 * step it is on, because seeding here is not a fake progress bar: it replays 55 scripted
 * conversations through the real runtime so that every gap on the Overview is a decision that
 * actually happened. A dead spinner would hide the one interesting thing about it.
 */
export function SeedingNotice({ detail }: { detail: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-3 rounded-xl border border-accent-line bg-accent-soft/50 px-4 py-4 sm:px-5"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="size-2 shrink-0 animate-shimmer rounded-full bg-accent"
        />
        <p className="min-w-0 text-sm font-medium text-ink">{detail}</p>
      </div>
      <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
        The workspace is being built in this browser: the scripted corpus is replayed through the
        same deterministic runtime the live chat uses, and whatever failures fall out become the
        gap events every number here is counted from. Nothing is pre-baked, which is why this
        takes a moment.
      </p>
    </div>
  );
}

/** The store could not open. Almost always private browsing with IndexedDB disabled. */
export function WorkspaceErrorNotice({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-xl border border-danger-line bg-danger-soft px-4 py-4 sm:px-5"
    >
      <p className="text-sm font-semibold text-danger-ink">The workspace could not be opened</p>
      <p className="text-[0.8125rem] leading-relaxed text-ink-muted">{message}</p>
      <p className="text-xs leading-relaxed text-ink-subtle">
        This demo stores everything locally in IndexedDB and never sends your data anywhere. Some
        private-browsing modes disable it entirely, in which case a normal window will work.
      </p>
    </div>
  );
}

/** A stated design limitation or scope boundary. These are load-bearing on this surface. */
export function DesignNote({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border border-dashed border-line-strong bg-surface-2/50 px-4 py-3',
        className
      )}
    >
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
        {title}
      </p>
      <div className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-muted">{children}</div>
    </div>
  );
}
