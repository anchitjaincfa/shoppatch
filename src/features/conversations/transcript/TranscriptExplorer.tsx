'use client';

/**
 * The seeded corpus, made interrogable.
 *
 * Every row is a real conversation the deterministic runtime executed — the seeded scripts at
 * bootstrap, and anything the visitor has just typed into the playground. The filters are the
 * ones an operator actually reaches for when something is wrong: what happened, why, did it
 * leave evidence behind, and did it hand over to a human.
 *
 * The `scenario` / `executed` distinction is read off `Conversation.dataOrigin`, never guessed,
 * because a surface that blurs "we ran this" and "we shipped this in the seed" has thrown away
 * the only thing that makes the rest of the screen worth believing.
 */

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Filter,
  MessagesSquare,
  SearchX,
  TriangleAlert,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/Table';
import { SectionCard } from '@/components/shell/SectionCard';
import { ProvenanceBadge } from '@/components/shell/ProvenanceBadge';
import type { ConversationId, GapCluster, Outcome, ReasonCode } from '@/core/types';
import {
  DEFAULT_FILTERS,
  SOURCE_LABEL,
  applyFilters,
  clusterHref,
  type ConversationSummary,
  type ExplorerFilters,
  type SortKey,
} from '../lib/derive';
import {
  OUTCOME_LABEL,
  OUTCOME_TONE,
  REASON_LABEL,
  fmtDateTime,
  reasonTone,
} from '../lib/labels';
import { Mono } from '../trace/primitives';

export interface TranscriptExplorerProps {
  summaries: readonly ConversationSummary[];
  filters: ExplorerFilters;
  onFiltersChange: (next: ExplorerFilters) => void;
  onOpen: (id: ConversationId) => void;
  /** Cluster lookup for the gap column, keyed by gap id. */
  clusterFor: (gapId: string) => GapCluster | null;
}

const OUTCOMES: Outcome[] = ['respond', 'clarify', 'escalate', 'abstain'];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'recent', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'turns', label: 'Most bot turns' },
  { value: 'outcome', label: 'Worst outcome first' },
];

export function TranscriptExplorer({
  summaries,
  filters,
  onFiltersChange,
  onOpen,
  clusterFor,
}: TranscriptExplorerProps) {
  const rows = React.useMemo(() => applyFilters([...summaries], filters), [summaries, filters]);

  /** Only offer reason codes the corpus actually contains — an empty filter is a dead end. */
  const reasonOptions = React.useMemo(() => {
    const seen = new Set<ReasonCode>();
    for (const s of summaries) for (const r of s.reasonCodes) seen.add(r);
    return [...seen].sort((a, b) => String(a).localeCompare(String(b)));
  }, [summaries]);

  const set = React.useCallback(
    <K extends keyof ExplorerFilters>(key: K, value: ExplorerFilters[K]) => {
      onFiltersChange({ ...filters, [key]: value });
    },
    [filters, onFiltersChange]
  );

  const dirty = React.useMemo(
    () =>
      (Object.keys(DEFAULT_FILTERS) as (keyof ExplorerFilters)[]).some(
        (k) => filters[k] !== DEFAULT_FILTERS[k]
      ),
    [filters]
  );

  const executedCount = summaries.filter((s) => s.tier === 'executed').length;

  return (
    <SectionCard
      title="Transcript corpus"
      description="Every conversation this workspace has, filtered the way an operator would: by what happened, why, and whether it left evidence behind."
      icon={<MessagesSquare />}
      provenance={executedCount > 0 ? 'executed' : 'scenario'}
      provenanceDetail={
        executedCount > 0
          ? `${executedCount} of ${summaries.length} conversations were executed here, in this browser session.`
          : 'Seeded scripts, each replayed through the real runtime at bootstrap.'
      }
      actions={
        <span className="hidden whitespace-nowrap text-xs text-ink-subtle sm:inline">
          {rows.length} of {summaries.length}
        </span>
      }
      flush
      footer={
        <span>
          <strong className="font-medium text-ink">Scenario</strong> means a seeded script;{' '}
          <strong className="font-medium text-ink">Executed</strong> means you just created it in
          the playground. Both ran through the identical runtime — the label describes where the
          question came from, not how the answer was produced.
        </span>
      }
    >
      {/* ── filters ─────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 border-b border-line px-4 py-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Input
            label="Search transcripts"
            placeholder="Any word a shopper or the bot said…"
            value={filters.query}
            onChange={(e) => set('query', e.target.value)}
            leadingIcon={<Filter aria-hidden="true" className="size-3.5" />}
            inputSize="sm"
            containerClassName="min-w-0"
          />
          <Select
            label="Outcome"
            selectSize="sm"
            value={filters.outcome}
            onChange={(e) => set('outcome', e.target.value as ExplorerFilters['outcome'])}
            options={[
              { value: 'all', label: 'Any outcome' },
              ...OUTCOMES.map((o) => ({ value: o, label: OUTCOME_LABEL[o] })),
            ]}
            containerClassName="min-w-0"
          />
          <Select
            label="Reason code"
            selectSize="sm"
            value={filters.reason}
            onChange={(e) => set('reason', e.target.value as ExplorerFilters['reason'])}
            options={[
              { value: 'all', label: 'Any reason code' },
              ...reasonOptions.map((r) => ({ value: String(r), label: String(r) })),
            ]}
            containerClassName="min-w-0"
          />
          <Select
            label="Sort"
            selectSize="sm"
            value={filters.sort}
            onChange={(e) => set('sort', e.target.value as SortKey)}
            options={SORT_OPTIONS}
            containerClassName="min-w-0"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Select
            label="Coverage gap"
            selectSize="sm"
            value={filters.gap}
            onChange={(e) => set('gap', e.target.value as ExplorerFilters['gap'])}
            options={[
              { value: 'all', label: 'Any' },
              { value: 'yes', label: 'Gap recorded' },
              { value: 'no', label: 'No gap' },
            ]}
            containerClassName="min-w-0 w-44"
          />
          <Select
            label="Origin"
            selectSize="sm"
            value={filters.source}
            onChange={(e) => set('source', e.target.value as ExplorerFilters['source'])}
            options={[
              { value: 'all', label: 'Any origin' },
              { value: 'scenario_seed', label: SOURCE_LABEL.scenario_seed },
              { value: 'demo_playground', label: SOURCE_LABEL.demo_playground },
              { value: 'upload', label: SOURCE_LABEL.upload },
            ]}
            containerClassName="min-w-0 w-44"
          />
          <Checkbox
            label="Escalated to a human"
            checked={filters.escalated === 'only'}
            onChange={(e) => set('escalated', e.target.checked ? 'only' : 'all')}
          />
          {dirty ? (
            <Button size="sm" variant="ghost" onClick={() => onFiltersChange(DEFAULT_FILTERS)}>
              Reset filters
            </Button>
          ) : null}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            size="sm"
            icon={<SearchX />}
            title="No conversations match"
            description="Nothing in the corpus satisfies every filter at once. Loosen one of them, or reset."
            action={
              <Button size="sm" variant="secondary" onClick={() => onFiltersChange(DEFAULT_FILTERS)}>
                Reset filters
              </Button>
            }
          />
        </div>
      ) : (
        <TableScroll className="max-h-[36rem] rounded-none border-0">
          <Table density="default">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Conversation</TableHeaderCell>
                <TableHeaderCell>Origin</TableHeaderCell>
                <TableHeaderCell numeric>Bot turns</TableHeaderCell>
                <TableHeaderCell>Final outcome</TableHeaderCell>
                <TableHeaderCell>Reason codes</TableHeaderCell>
                <TableHeaderCell>Coverage gap</TableHeaderCell>
                <TableHeaderCell>Started</TableHeaderCell>
                <TableHeaderCell className="text-right">
                  <span className="sr-only">Open</span>
                </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <Row key={String(row.conversation.id)} row={row} onOpen={onOpen} clusterFor={clusterFor} />
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
    </SectionCard>
  );
}

function Row({
  row,
  onOpen,
  clusterFor,
}: {
  row: ConversationSummary;
  onOpen: (id: ConversationId) => void;
  clusterFor: TranscriptExplorerProps['clusterFor'];
}) {
  const cluster = row.gaps.length > 0 ? clusterFor(String(row.gaps[0].id)) : null;

  return (
    <TableRow className={cn(row.gapRecorded && 'bg-warn-soft/25')}>
      <TableCell className="min-w-[16rem] max-w-[26rem] align-top">
        <button
          type="button"
          onClick={() => onOpen(row.conversation.id)}
          className="group flex min-w-0 flex-col items-start gap-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span className="line-clamp-2 text-[0.8125rem] font-medium leading-snug text-ink group-hover:text-accent">
            “{row.opener}”
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <Mono>{row.conversation.externalId}</Mono>
            <span className="text-[0.6875rem] text-ink-subtle">
              {row.messageCount} message{row.messageCount === 1 ? '' : 's'}
            </span>
          </span>
        </button>
      </TableCell>

      <TableCell nowrap className="align-top">
        <div className="flex flex-col items-start gap-1">
          <ProvenanceBadge
            tier={row.tier}
            size="sm"
            detail={
              row.tier === 'executed'
                ? 'Created in the playground during this session and executed by the runtime.'
                : 'Seeded script, replayed through the same runtime at bootstrap.'
            }
          />
          <span className="text-[0.6875rem] text-ink-subtle">
            {SOURCE_LABEL[row.conversation.source]}
          </span>
        </div>
      </TableCell>

      <TableCell numeric className="align-top">
        {row.botTurns}
      </TableCell>

      <TableCell nowrap className="align-top">
        {row.finalOutcome ? (
          <div className="flex flex-col items-start gap-1">
            <Badge variant={OUTCOME_TONE[row.finalOutcome]} dot>
              {OUTCOME_LABEL[row.finalOutcome]}
            </Badge>
            {row.escalated ? <Badge variant="neutral">escalated</Badge> : null}
          </div>
        ) : (
          <span className="text-xs text-ink-subtle">no bot turn</span>
        )}
      </TableCell>

      <TableCell className="min-w-[13rem] max-w-[20rem] align-top">
        {row.reasonCodes.length === 0 ? (
          <span className="text-xs text-ink-subtle">—</span>
        ) : (
          <ul className="flex flex-col gap-1">
            {row.reasonCodes.map((code) => (
              <li key={String(code)} className="flex flex-wrap items-center gap-1.5">
                <Badge variant={reasonTone(code)}>{REASON_LABEL[code]}</Badge>
                <Mono>{code}</Mono>
              </li>
            ))}
          </ul>
        )}
      </TableCell>

      <TableCell className="min-w-[12rem] align-top">
        {row.gaps.length === 0 ? (
          <span className="text-xs text-ink-subtle">none</span>
        ) : (
          <div className="flex flex-col items-start gap-1">
            <Badge variant="warn" icon={<TriangleAlert aria-hidden="true" className="size-3" />}>
              {row.gaps.length === 1 ? '1 gap' : `${row.gaps.length} gaps`}
            </Badge>
            {cluster ? (
              <Link
                href={clusterHref(cluster.id)}
                className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
              >
                {cluster.label}
                <ArrowUpRight aria-hidden="true" className="size-3" />
              </Link>
            ) : (
              <span className="text-[0.6875rem] text-ink-subtle">not clustered yet</span>
            )}
          </div>
        )}
      </TableCell>

      <TableCell nowrap className="align-top">
        <span className="tabular text-xs text-ink-muted">{fmtDateTime(row.startedAt)}</span>
      </TableCell>

      <TableCell className="text-right align-top">
        <Button size="sm" variant="secondary" onClick={() => onOpen(row.conversation.id)}>
          Transcript
        </Button>
      </TableCell>
    </TableRow>
  );
}
