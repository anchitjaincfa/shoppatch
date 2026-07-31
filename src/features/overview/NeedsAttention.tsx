'use client';

/**
 * The actual call to action.
 *
 * Everything above this on the page is context; this is the part that says what to do next.
 * Each row is an open gap cluster from the newest analysis run, ranked by how many shoppers
 * hit it, with two of their real questions quoted verbatim as evidence of DEMAND — never as
 * evidence of the answer. The answer comes from the merchant, on the Patches surface, with
 * provenance attached.
 */

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, ListChecks, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles } from '@/components/ui/button-styles';
import { NAV } from '@/components/shell/nav';
import { SectionCard } from '@/components/shell/SectionCard';
import { countLabel, formatPercent, formatRelativeTime, truncate } from '@/lib/workspace/format';
import { WrappingTitle } from '@/features/deployments/atoms';
import type { AttentionItem, OverviewModel } from './lib/view-model';

const PATCHES_HREF = NAV.find((n) => n.label === 'Patches')?.href ?? '/patches';

export function NeedsAttention({ model, now }: { model: OverviewModel; now: number }) {
  const { attention, hiddenOpenClusters, latestAnalysis } = model;

  return (
    <SectionCard
      icon={<ListChecks />}
      title={<WrappingTitle>Needs your attention</WrappingTitle>}
      description="Open gap clusters from the newest analysis run, ranked by how many shoppers asked. Answering the top one changes the most conversations."
      provenance="executed"
      provenanceDetail="Clusters and their volumes are computed in this browser from recorded gap events."
      actions={
        attention.length > 0 ? (
          // Hidden on the narrowest layout: every row below carries its own action, and a
          // shrink-0 button in the header slot truncates the card title at 320px.
          <Link href={PATCHES_HREF} className={buttonStyles('primary', 'sm', 'hidden sm:inline-flex')}>
            Open patches
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null
      }
      footer={
        hiddenOpenClusters > 0 ? (
          <span>
            {countLabel(hiddenOpenClusters, 'more open cluster')} not shown.{' '}
            <Link href={PATCHES_HREF} className="text-accent-soft-ink underline underline-offset-2">
              See all of them on Patches
            </Link>
            .
          </span>
        ) : undefined
      }
    >
      {attention.length === 0 ? (
        <EmptyState
          size="sm"
          icon={<Sparkles />}
          title={
            latestAnalysis
              ? 'No open clusters right now'
              : 'No analysis has been run on this corpus yet'
          }
          description={
            latestAnalysis
              ? 'Every cluster from the newest analysis run has been patched or dismissed. New gaps will appear here after the next run.'
              : 'Clustering groups recorded gaps into named patterns. Until a run exists there is nothing to rank, and inventing a priority list would be worse than an empty one.'
          }
          action={
            <Link href={PATCHES_HREF} className={buttonStyles('secondary', 'sm')}>
              Go to patches
            </Link>
          }
        />
      ) : (
        <ol className="flex flex-col gap-3">
          {attention.map((item, i) => (
            <AttentionRow key={String(item.cluster.id)} item={item} rank={i + 1} now={now} />
          ))}
        </ol>
      )}
    </SectionCard>
  );
}

function AttentionRow({ item, rank, now }: { item: AttentionItem; rank: number; now: number }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface-2/50 p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="tabular mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-xs font-semibold text-ink-muted"
          >
            {rank}
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <h3 className="min-w-0 break-words text-[0.9375rem] font-semibold tracking-tight text-ink">
              {item.cluster.label}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="danger" size="sm" className="tabular" dot>
                {countLabel(item.gapCount, 'shopper')}
              </Badge>
              <Badge variant="outline" size="sm" className="tabular">
                {formatPercent(item.shareOfGaps)} of all gaps
              </Badge>
              {item.singleton ? (
                <Badge
                  variant="neutral"
                  size="sm"
                  title="One shopper is not a pattern. Shown for completeness, not as a priority."
                >
                  Single shopper
                </Badge>
              ) : null}
              {item.lastSeen ? (
                <span className="text-xs text-ink-subtle">
                  last seen {formatRelativeTime(item.lastSeen, now)}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <Link
          href={PATCHES_HREF}
          className={buttonStyles(item.hasPatch ? 'secondary' : 'primary', 'sm', 'shrink-0')}
        >
          {item.hasPatch ? 'Open the patch' : 'Draft a patch'}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>

      {item.exemplars.length > 0 ? (
        <ul className="flex flex-col gap-1.5 border-l-2 border-line-strong pl-3">
          {item.exemplars.map((question, i) => (
            <li key={i} className="min-w-0 break-words text-[0.8125rem] italic leading-relaxed text-ink-muted">
              “{truncate(question, 140)}”
            </li>
          ))}
        </ul>
      ) : null}

      {item.suggestedFactKeys.length > 0 ? (
        <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-ink-subtle">
          <span>Needs an authorised answer for</span>
          {item.suggestedFactKeys.map((key) => (
            <code
              key={key}
              className="break-all rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink-muted"
            >
              {key}
            </code>
          ))}
        </p>
      ) : null}
    </li>
  );
}
