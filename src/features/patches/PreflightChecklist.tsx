'use client';

import * as React from 'react';
import { CheckCircle2, CircleSlash, Info, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';
import type { PreflightReport } from '@/core/types';
import { PREFLIGHT_LABEL } from './model';

export interface PreflightChecklistProps {
  report: PreflightReport | null;
  className?: string;
}

/**
 * ADVISORY PREVIEW — never permission.
 *
 * The authoritative version of these named checks runs inside the store's promotion
 * transaction, where a concurrent revocation cannot race between the check and the swap.
 * This copy is here so a merchant can read what will be checked and why something is not
 * ready, and the wording says exactly that: a green list is not an entitlement.
 */
export function PreflightChecklist({ report, className }: PreflightChecklistProps) {
  if (!report) {
    return (
      <p className={cn('text-[0.8125rem] text-ink-subtle', className)}>
        No preflight preview is available for this patch yet.
      </p>
    );
  }

  const failed = report.checks.filter((c) => !c.passed).length;

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" uppercase icon={<Info />}>
          advisory
        </Badge>
        <Badge variant={report.ok ? 'ok' : 'neutral'}>
          {report.checks.length - failed} of {report.checks.length} checks pass right now
        </Badge>
      </div>

      <p className="max-w-3xl text-[0.8125rem] leading-relaxed text-ink-muted">
        This is a preview of the deployment check, computed from the snapshot in this browser.
        The store runs the same {report.checks.length} named checks again{' '}
        <strong className="font-medium text-ink">inside the promotion transaction</strong>, and
        that run is the authoritative one. A fully green list here means &ldquo;nothing is known to
        be wrong yet&rdquo;, not &ldquo;you may ship&rdquo;.
      </p>

      <ol className="flex min-w-0 flex-col divide-y divide-line overflow-hidden rounded-lg border border-line">
        {report.checks.map((check, i) => (
          <li
            key={`${check.name}-${i}`}
            className={cn(
              'flex min-w-0 items-start gap-2.5 px-3 py-2',
              check.passed ? 'bg-surface' : 'bg-surface-2/60'
            )}
          >
            <span aria-hidden="true" className="mt-0.5 shrink-0">
              {check.passed ? (
                <CheckCircle2 className="size-4 text-ok" />
              ) : check.detail.startsWith('not evaluated') ? (
                <CircleSlash className="size-4 text-ink-subtle" />
              ) : (
                <XCircle className="size-4 text-danger" />
              )}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[0.8125rem] leading-snug text-ink">
                {PREFLIGHT_LABEL[check.name] ?? check.name}
                <span className="sr-only">{check.passed ? ' — passing' : ' — not passing'}</span>
              </span>
              <span className="min-w-0 break-words font-mono text-[0.6875rem] leading-relaxed text-ink-subtle">
                {check.name} · {check.detail}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
