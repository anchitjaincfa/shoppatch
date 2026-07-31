'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowUpRight, Ban, Lock, MessagesSquare, Quote } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { GapCluster, GapEvent, Patch } from '@/core/types';
import { evidenceWindow, shortDate, shortDateTime } from './model';

export interface EvidencePaneProps {
  patch: Patch;
  cluster: GapCluster | null;
  gaps: GapEvent[];
}

/**
 * THE LEFT-HAND SIDE. Read-only by construction, not by convention.
 *
 * This component renders `patch.evidence` (quoted questions) and the GapEvents behind them.
 * It takes no callback that could write to the authorization form, holds no shared state
 * with it, and offers no "use this as the answer" affordance — because there is no such
 * operation. Everything here is evidence of DEMAND.
 */
export function EvidencePane({ patch, cluster, gaps }: EvidencePaneProps) {
  const gapById = React.useMemo(
    () => new Map(gaps.map((g) => [String(g.id), g])),
    [gaps]
  );
  const window = evidenceWindow(gaps);
  const reasonCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of gaps) counts.set(g.reasonCode, (counts.get(g.reasonCode) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [gaps]);

  return (
    <section
      aria-labelledby="evidence-heading"
      className="flex min-w-0 flex-col bg-surface-2/50"
    >
      <header className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="evidence-heading"
            className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight text-ink"
          >
            <MessagesSquare aria-hidden="true" className="size-4 shrink-0 text-ink-subtle" />
            What shoppers asked
          </h2>
          <Badge variant="outline" icon={<Lock />} uppercase>
            read-only
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          {patch.evidence.length} quoted question{patch.evidence.length === 1 ? '' : 's'} the bot
          could not answer
          {window.first ? `, ${shortDate(window.first)} – ${shortDate(window.last)}` : ''}. This is
          why the patch exists. It is not what the patch says.
        </p>
      </header>

      <div className="flex items-start gap-2 border-b border-line bg-danger-soft/40 px-4 py-2 sm:px-5">
        <Ban aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-danger" />
        <p className="text-xs leading-relaxed text-ink-muted">
          Nothing on this side can fill anything on the right. A shopper saying “you shipped to
          Canada last year” is a claim about your business, not a record of it.
        </p>
      </div>

      {cluster ? (
        <dl className="grid grid-cols-2 gap-px border-b border-line bg-line">
          <Stat label="Cluster" value={cluster.label} />
          <Stat label="Status" value={cluster.status} />
          <Stat label="Members" value={`${cluster.memberGapIds.length}`} />
          <Stat
            label="Why it abstained"
            value={
              reasonCounts.length === 0
                ? '—'
                : reasonCounts.map(([code, n]) => `${code} ×${n}`).join(', ')
            }
          />
        </dl>
      ) : null}

      <ol className="flex min-w-0 flex-col divide-y divide-line">
        {patch.evidence.map((e) => {
          const gap = gapById.get(String(e.gapEventId));
          return (
            <li key={String(e.gapEventId)} className="flex flex-col gap-1.5 px-4 py-3 sm:px-5">
              <p className="flex gap-2 text-[0.8125rem] leading-relaxed text-ink">
                <Quote aria-hidden="true" className="mt-1 size-3 shrink-0 text-ink-subtle" />
                <span className="min-w-0 break-words">{e.quotedQuestion}</span>
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-5 text-[0.6875rem] text-ink-subtle">
                <span className="font-mono">{String(e.gapEventId)}</span>
                {gap ? <span>{shortDateTime(gap.createdAt)}</span> : null}
                {gap ? (
                  <span className="rounded border border-line bg-surface px-1 py-px font-mono">
                    {gap.reasonCode}
                  </span>
                ) : null}
                {gap && gap.topScore !== null ? (
                  <span className="tabular">
                    score {gap.topScore.toFixed(2)} / threshold {gap.threshold.toFixed(2)}
                  </span>
                ) : null}
                <Link
                  href={`/conversations?id=${encodeURIComponent(String(e.conversationId))}`}
                  className="inline-flex items-center gap-0.5 rounded text-accent underline underline-offset-2 hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  transcript
                  <ArrowUpRight aria-hidden="true" className="size-3" />
                </Link>
              </div>
            </li>
          );
        })}
        {patch.evidence.length === 0 ? (
          <li className="px-4 py-6 text-center text-[0.8125rem] text-ink-subtle sm:px-5">
            No quoted questions were carried into this patch.
          </li>
        ) : null}
      </ol>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 bg-surface-2/50 px-4 py-2 sm:px-5">
      <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
        {label}
      </dt>
      <dd className="mt-0.5 min-w-0 break-words text-[0.8125rem] text-ink-muted">{value}</dd>
    </div>
  );
}
