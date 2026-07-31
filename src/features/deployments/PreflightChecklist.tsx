'use client';

/**
 * The preflight report, rendered in full.
 *
 * ⚠ ADVISORY. The report shown before you press Promote is the *client-side mirror* in
 * `core/patches/preflight.ts`. The authoritative check runs inside the store's promotion
 * transaction, in the same transaction as the generation compare-and-swap, which is the only
 * place a concurrent revocation cannot race between the check and the swap. So this list
 * explains and it enables a button — it never grants permission, and when a promotion fails
 * the report the STORE returned is rendered in preference to this one.
 */

import * as React from 'react';
import { CheckCircle2, CircleSlash, ShieldAlert, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import type { PreflightCheck, PreflightReport } from '@/core/types';
import { preflightLabel } from './lib/model';

export interface PreflightChecklistProps {
  report: PreflightReport;
  /** 'advisory' is the pre-flight preview; 'authoritative' is what the store just returned. */
  origin: 'advisory' | 'authoritative';
  className?: string;
}

const NOT_EVALUATED = 'not evaluated — an earlier check failed';

export function PreflightChecklist({ report, origin, className }: PreflightChecklistProps) {
  const passed = report.checks.filter((c) => c.passed).length;

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
          {origin === 'advisory' ? 'Advisory preflight' : 'Preflight returned by the store'}
        </span>
        <Badge variant={report.ok ? 'ok' : 'danger'} size="sm" className="tabular" dot>
          {passed}/{report.checks.length} passing
        </Badge>
      </div>

      {origin === 'advisory' ? (
        <p className="flex items-start gap-2 rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-xs leading-relaxed text-warn-ink">
          <ShieldAlert aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span>
            <span className="font-semibold uppercase tracking-[0.06em]">Advisory only</span> — this
            is a preview of the check, not permission to ship. The authoritative version runs inside
            the promotion transaction alongside the compare-and-swap, so a fact revoked one
            millisecond from now still blocks the promotion even though every line below is green.
          </span>
        </p>
      ) : (
        <p className="flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs leading-relaxed text-ink-muted">
          <ShieldAlert aria-hidden="true" className="mt-px size-3.5 shrink-0 text-ink-subtle" />
          <span>
            This is the report the store produced inside the promotion transaction. It is the one
            that decided the outcome.
          </span>
        </p>
      )}

      <ol className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
        {report.checks.map((check, i) => (
          <CheckRow key={`${check.name}-${i}`} check={check} index={i + 1} />
        ))}
      </ol>
    </div>
  );
}

function CheckRow({ check, index }: { check: PreflightCheck; index: number }) {
  const skipped = !check.passed && check.detail === NOT_EVALUATED;
  const Icon = check.passed ? CheckCircle2 : skipped ? CircleSlash : XCircle;
  const tone = check.passed ? 'text-ok' : skipped ? 'text-ink-subtle' : 'text-danger';

  return (
    <li className="flex items-start gap-3 px-3 py-2.5">
      <span className="tabular mt-px w-5 shrink-0 text-right text-[0.6875rem] leading-5 text-ink-subtle">
        {index}
      </span>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', tone)} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            'text-[0.8125rem] font-medium leading-snug',
            check.passed ? 'text-ink' : skipped ? 'text-ink-muted' : 'text-danger-ink'
          )}
        >
          {preflightLabel(check.name)}
          <span className="sr-only">
            {check.passed ? ' — passed' : skipped ? ' — not evaluated' : ' — failed'}
          </span>
        </span>
        <code className="break-words font-mono text-[0.6875rem] leading-relaxed text-ink-subtle">
          {check.name} · {check.detail}
        </code>
      </span>
    </li>
  );
}
