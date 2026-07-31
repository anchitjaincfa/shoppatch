'use client';

import * as React from 'react';
import { GitPullRequest, Inbox, MessageCircleQuestion, Quote, Tag, X } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/cn';
import type { ClusterId, PatchId } from '@/core/types';
import {
  CLUSTER_FILTERS,
  PATCH_STATUS_LABEL,
  PATCH_STATUS_TONE,
  filterClusters,
  shortDate,
  type ClusterFilter,
  type ClusterRow,
} from './model';

export interface ClusterListProps {
  rows: ClusterRow[];
  filter: ClusterFilter;
  onFilterChange: (f: ClusterFilter) => void;
  onDraft: (id: ClusterId) => void;
  onDismiss: (id: ClusterId) => void;
  onOpenPatch: (id: PatchId) => void;
  busy: boolean;
  canDraft: boolean;
  pendingClusterId: ClusterId | null;
}

/**
 * Open gap clusters, ranked by volume. Everything here is EVIDENCE OF DEMAND: counts,
 * quoted questions, dates, distinguishing terms. Nothing in this list is an answer, and the
 * only thing "Draft a patch" carries forward is the topic, the evidence and the fact KEYS.
 */
export function ClusterList({
  rows,
  filter,
  onFilterChange,
  onDraft,
  onDismiss,
  onOpenPatch,
  busy,
  canDraft,
  pendingClusterId,
}: ClusterListProps) {
  const visible = filterClusters(rows, filter);
  const counts = React.useMemo(() => {
    const c = { open: 0, patched: 0, dismissed: 0, all: rows.length };
    for (const r of rows) c[r.cluster.status] += 1;
    return c;
  }, [rows]);

  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-label="Filter clusters by status"
        className="flex flex-wrap items-center gap-1.5"
      >
        {CLUSTER_FILTERS.map((f) => {
          const active = filter === f.value;
          return (
            <button
              key={f.value}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(f.value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.8125rem] font-medium transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                active
                  ? 'border-accent-line bg-accent-soft text-accent-soft-ink'
                  : 'border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
              )}
            >
              {f.label}
              <span className="tabular text-xs text-ink-subtle">{counts[f.value]}</span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title={`No ${filter === 'all' ? '' : filter} clusters`}
          description="Clusters appear after the analysis run groups unanswered shopper questions. Run analysis from the Overview surface to refresh them."
          footnote="A cluster is evidence that people keep asking something. It is never evidence of the answer."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((row) => (
            <ClusterCard
              key={row.cluster.id}
              row={row}
              onDraft={onDraft}
              onDismiss={onDismiss}
              onOpenPatch={onOpenPatch}
              busy={busy}
              canDraft={canDraft}
              pending={pendingClusterId === row.cluster.id}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ClusterCard({
  row,
  onDraft,
  onDismiss,
  onOpenPatch,
  busy,
  canDraft,
  pending,
}: {
  row: ClusterRow;
  onDraft: (id: ClusterId) => void;
  onDismiss: (id: ClusterId) => void;
  onOpenPatch: (id: PatchId) => void;
  busy: boolean;
  canDraft: boolean;
  pending: boolean;
}) {
  const { cluster } = row;
  const existing = row.patches[0] ?? null;
  const dismissed = cluster.status === 'dismissed';

  return (
    <li>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold tracking-tight text-ink">{cluster.label}</h3>
                <Badge
                  variant={
                    cluster.status === 'open'
                      ? 'accent'
                      : cluster.status === 'patched'
                        ? 'ok'
                        : 'neutral'
                  }
                >
                  {cluster.status}
                </Badge>
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-subtle">
                <span className="inline-flex items-center gap-1">
                  <MessageCircleQuestion aria-hidden="true" className="size-3.5" />
                  <span className="tabular font-medium text-ink-muted">{row.count}</span>
                  unanswered question{row.count === 1 ? '' : 's'}
                </span>
                <span>
                  first {shortDate(row.firstSeen)} · last {shortDate(row.lastSeen)}
                </span>
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {existing ? (
                <Button
                  size="sm"
                  variant="secondary"
                  leadingIcon={<GitPullRequest />}
                  onClick={() => onOpenPatch(existing.id)}
                >
                  Open patch
                  <Badge variant={PATCH_STATUS_TONE[existing.status]} className="ml-1">
                    {PATCH_STATUS_LABEL[existing.status]}
                  </Badge>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  leadingIcon={<GitPullRequest />}
                  loading={pending}
                  disabled={busy || !canDraft || dismissed}
                  onClick={() => onDraft(cluster.id)}
                >
                  Draft a patch
                </Button>
              )}
              {!dismissed ? (
                <Button
                  size="sm"
                  variant="ghost"
                  leadingIcon={<X />}
                  disabled={busy}
                  onClick={() => onDismiss(cluster.id)}
                >
                  Dismiss
                </Button>
              ) : null}
            </div>
          </div>

          {cluster.topTerms.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
                <Tag aria-hidden="true" className="size-3" />
                distinguishing terms
              </span>
              {cluster.topTerms.slice(0, 8).map((t) => (
                <span
                  key={t}
                  className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink-muted"
                >
                  {t}
                </span>
              ))}
            </div>
          ) : null}

          {cluster.exemplarQuestions.length > 0 ? (
            <ul className="flex flex-col gap-1.5 border-l-2 border-line-strong pl-3">
              {cluster.exemplarQuestions.slice(0, 3).map((q, i) => (
                <li key={i} className="flex gap-1.5 text-[0.8125rem] leading-relaxed text-ink-muted">
                  <Quote aria-hidden="true" className="mt-1 size-3 shrink-0 text-ink-subtle" />
                  <span className="min-w-0 break-words">{q}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {cluster.suggestedFactKeys.length > 0 ? (
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-ink-subtle">
              <span className="font-semibold uppercase tracking-[0.06em]">
                fact keys this implies
              </span>
              {cluster.suggestedFactKeys.map((k) => (
                <code key={String(k)} className="font-mono text-[0.6875rem] text-ink-muted">
                  {String(k)}
                </code>
              ))}
              <span className="w-full text-ink-subtle">
                Keys, not values — nobody has said what these are yet.
              </span>
            </p>
          ) : null}
        </div>
      </Card>
    </li>
  );
}
