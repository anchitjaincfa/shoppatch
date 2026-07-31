'use client';

/**
 * A conflict, rendered as a conflict.
 *
 * When a deployment command comes back with `code: 'conflict'`, the generation it expected is
 * no longer the generation the store holds: something else moved the deployment between this
 * page reading it and the command arriving. There are exactly three honest responses —
 * re-read the world, rebase the work onto the new base, or abandon it.
 *
 * There is deliberately no "continue anyway". The compare-and-swap is the mechanism that
 * makes "exactly one of two concurrent promotions wins" true; a UI affordance that retried
 * with a stale generation would not be overriding a warning, it would be asking the store to
 * ship something that was never checked against the world it is shipping into. The domain has
 * no operation for that, so neither does this panel.
 */

import * as React from 'react';
import { GitPullRequest, RotateCcw, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { buttonStyles } from '@/components/ui/button-styles';
import { NAV } from '@/components/shell/nav';
import { PreflightChecklist } from './PreflightChecklist';
import type { PreflightReport } from '@/core/types';

const PATCHES_HREF = NAV.find((n) => n.label === 'Patches')?.href ?? '/patches';

export interface ConflictPanelProps {
  /** The message the store returned, verbatim. It names both generations. */
  message: string;
  /** The generation this page was showing when the command was issued. */
  expectedGeneration: number | null;
  /** The generation the store holds now, after the mandatory re-read. */
  currentGeneration: number;
  /** Present when the failure carried a report — always the store's, never the preview. */
  report?: PreflightReport | null;
  onReRead(): void;
  onAbandon(): void;
}

export function ConflictPanel({
  message,
  expectedGeneration,
  currentGeneration,
  report,
  onReRead,
  onAbandon,
}: ConflictPanelProps) {
  return (
    <section
      role="alert"
      aria-labelledby="deployment-conflict-title"
      className="flex flex-col gap-4 rounded-xl border border-danger-line bg-danger-soft px-4 py-4 sm:px-5"
    >
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-danger" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3
            id="deployment-conflict-title"
            className="text-sm font-semibold tracking-tight text-danger-ink"
          >
            The deployment moved. Your command was not applied.
          </h3>
          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            Nothing shipped and nothing was written. The command carried the generation this page
            was showing, the store held a different one, and the compare-and-swap refused rather
            than proceeding against a world it had not checked.
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-3 rounded-lg border border-danger-line bg-surface px-4 py-3 sm:grid-cols-3">
        <div className="flex flex-col gap-0.5">
          <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            Generation sent
          </dt>
          <dd className="tabular text-lg font-semibold text-ink">
            {expectedGeneration === null ? '—' : expectedGeneration}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            Generation now
          </dt>
          <dd className="tabular text-lg font-semibold text-danger-ink">{currentGeneration}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-1">
          <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            Store said
          </dt>
          <dd className="break-words font-mono text-[0.6875rem] leading-relaxed text-ink-muted">
            {message}
          </dd>
        </div>
      </dl>

      {report ? <PreflightChecklist report={report} origin="authoritative" /> : null}

      <div className="flex flex-col gap-2">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
          What you can do
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" leadingIcon={<RotateCcw />} onClick={onReRead}>
            Re-read the deployment
          </Button>
          <Link href={PATCHES_HREF} className={buttonStyles('secondary', 'sm')}>
            <GitPullRequest aria-hidden="true" className="size-4" />
            Rebase the patch on the new base
          </Link>
          <Button variant="ghost" size="sm" leadingIcon={<Trash2 />} onClick={onAbandon}>
            Abandon this attempt
          </Button>
        </div>
        <ul className="flex list-disc flex-col gap-1.5 pl-4 text-xs leading-relaxed text-ink-muted marker:text-ink-subtle">
          <li>
            <span className="font-medium text-ink">Re-read</span> discards what this page was
            showing and re-reads the store. The workspace already re-read on failure, so this is
            about your intent, not the data.
          </li>
          <li>
            <span className="font-medium text-ink">Rebase</span> recompiles the candidate against
            what is live now. A candidate compiled from a superseded base cannot pass preflight
            check 3, and no amount of retrying changes that.
          </li>
          <li>
            <span className="font-medium text-ink">Abandon</span> leaves everything exactly as it
            is. The transition log already shows what actually happened.
          </li>
        </ul>
      </div>
    </section>
  );
}
