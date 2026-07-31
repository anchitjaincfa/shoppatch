'use client';

/**
 * Conflict detection, displayed.
 *
 * This is a correctness feature rather than a report: a knowledge base that contradicts
 * itself is how a bot ends up confidently wrong, and none of these contradictions are
 * visible from any single row. Each one names the records involved and the next step,
 * and never proposes an answer — proposing the answer is the merchant's job.
 */

import * as React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { CONFLICT_CHECKS, type Conflict } from '../lib/derive';
import { Mono } from './chrome';

export function ConflictPanel({ conflicts }: { conflicts: readonly Conflict[] }) {
  if (conflicts.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-lg border border-ok-line bg-ok-soft px-4 py-3">
          <CheckCircle2 aria-hidden="true" className="mt-px size-[1.05rem] shrink-0 text-ok" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">No contradictions found</p>
            <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-muted">
              Every fact key resolves to exactly one revision, no two approved revisions claim
              the same stretch of time, and every fact a deployed article binds to is present
              and unrevoked.
            </p>
          </div>
        </div>
        <ChecksRun />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {conflicts.map((conflict) => (
          <li
            key={conflict.id}
            className="rounded-lg border border-danger-line bg-danger-soft/60 px-4 py-3"
          >
            <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-[1.05rem] shrink-0 text-danger"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-ink">{conflict.title}</p>
                  <Badge variant={conflict.severity === 'blocking' ? 'danger' : 'warn'}>
                    {conflict.severity === 'blocking' ? 'Blocking' : 'Warning'}
                  </Badge>
                </div>
                <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
                  {conflict.detail}
                </p>
                <p className="text-[0.8125rem] leading-relaxed text-ink">
                  <span className="font-medium">Next step: </span>
                  {conflict.remedy}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                  <Mono className="text-[0.6875rem] text-ink-subtle">{conflict.key}</Mono>
                  {conflict.factIds.map((id) => (
                    <Mono key={String(id)} className="text-[0.6875rem] text-ink-subtle">
                      {id}
                    </Mono>
                  ))}
                  {conflict.articleIds.map((id) => (
                    <Mono key={String(id)} className="text-[0.6875rem] text-ink-subtle">
                      {id}
                    </Mono>
                  ))}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <ChecksRun />
    </div>
  );
}

/** Naming the checks that ran matters as much as the findings — an empty list is a claim. */
function ChecksRun() {
  return (
    <div className="rounded-lg border border-line bg-surface-2/50 px-4 py-3">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
        Checks run against the ledger and the deployed version
      </p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {CONFLICT_CHECKS.map((check) => (
          <li key={check.kind} className="text-[0.8125rem] leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">{check.label}</span>
            <span className="mx-1.5 text-ink-subtle">·</span>
            {check.question}
          </li>
        ))}
      </ul>
    </div>
  );
}
