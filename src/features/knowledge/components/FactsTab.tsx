'use client';

/**
 * The authoritative fact table.
 *
 * Every commitment the bot is allowed to make is one row here. The table shows the value a
 * shopper would be quoted, the authority behind it, and the revision that authority attaches
 * to; expanding a row shows the full insert-only history for that key, including which
 * revision superseded which.
 *
 * History is genuine. Fact rows are INSERT-ONLY — `(key, revision)` is immutable once
 * written — so what you see below is the record, not a reconstruction from an audit log.
 */

import * as React from 'react';
import { CircleSlash, Filter, Library, ListTree, SearchX } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { KeyValueList } from '@/components/shell/KeyValueList';
import { SectionCard } from '@/components/shell/SectionCard';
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
import type { PolicyFact } from '@/core/types';
import type { Conflict, FactKeyView, FactLifecycle, KnowledgeModel } from '../lib/derive';
import {
  FACT_VALUE_TYPE_LABEL,
  actorLabel,
  describeFactValue,
  describeProvenance,
  formatDate,
  formatDateTime,
  formatEffectiveRange,
} from '../lib/format';
import {
  DesignNote,
  DetailPanel,
  LifecycleBadge,
  LifecycleLegend,
  Mono,
  ProvenanceChip,
  RowDisclosure,
} from './chrome';
import { ConflictPanel } from './ConflictPanel';

type StatusFilter = 'all' | 'live' | 'attention';

export interface FactsTabProps {
  model: KnowledgeModel;
  onRevoke: (fact: PolicyFact) => void;
  canRevoke: boolean;
  busy: boolean;
}

export function FactsTab({ model, onRevoke, canRevoke, busy }: FactsTabProps) {
  const [query, setQuery] = React.useState('');
  const [status, setStatus] = React.useState<StatusFilter>('all');
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set());

  const conflictsByKey = React.useMemo(() => {
    const map = new Map<string, Conflict[]>();
    for (const c of model.conflicts) {
      const list = map.get(String(c.key)) ?? [];
      list.push(c);
      map.set(String(c.key), list);
    }
    return map;
  }, [model.conflicts]);

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return model.factKeys.filter((view) => {
      if (status === 'live' && view.current === null) return false;
      if (
        status === 'attention' &&
        view.current !== null &&
        view.conflictIds.length === 0 &&
        view.openPolicyTask === null
      ) {
        return false;
      }
      if (q.length === 0) return true;
      const haystack = [
        String(view.key),
        view.current ? describeFactValue(view.current.fact.value) : '',
        ...view.revisions.map((r) => describeFactValue(r.fact.value)),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [model.factKeys, query, status]);

  const usedLifecycles = React.useMemo(() => {
    const set = new Set<FactLifecycle>();
    for (const view of model.factKeys) for (const r of view.revisions) set.add(r.lifecycle);
    return [...set];
  }, [model.factKeys]);

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Conflict detection"
        description="Computed from the ledger and the deployed version on every render. A knowledge base that contradicts itself is how a bot ends up confidently wrong."
        provenance="executed"
        provenanceDetail={`Evaluated as of ${formatDateTime(model.asOf)}`}
        icon={<ListTree />}
      >
        <ConflictPanel conflicts={model.conflicts} />
      </SectionCard>

      <SectionCard
        title="Policy facts"
        description="Each row is one fact key. The value shown is the revision the runtime resolves right now; expand a row for the full insert-only history."
        provenance="executed"
        provenanceDetail={`Resolved as of ${formatDateTime(model.asOf)}`}
        icon={<Library />}
        flush
        actions={
          <span className="hidden text-xs text-ink-subtle sm:inline">
            {rows.length} of {model.factKeys.length} keys
          </span>
        }
        footer={
          <span>
            Resolution rule: among revisions of one key with status <em>approved</em>, take
            those whose <Mono className="text-[0.6875rem]">[effectiveFrom, effectiveTo)</Mono>{' '}
            contains the reference instant; the highest revision wins.
          </span>
        }
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-end">
          <Input
            label="Filter"
            placeholder="Fact key or value…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leadingIcon={<Filter aria-hidden="true" className="size-3.5" />}
            inputSize="sm"
            containerClassName="min-w-0 flex-1"
          />
          <Select
            label="Show"
            selectSize="sm"
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            options={[
              { value: 'all', label: 'All keys' },
              { value: 'live', label: 'Resolvable now' },
              { value: 'attention', label: 'Needs attention' },
            ]}
            containerClassName="sm:w-48"
          />
        </div>

        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              size="sm"
              icon={<SearchX />}
              title="No fact keys match"
              description="Clear the filter, or switch the status selector back to all keys."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setQuery('');
                    setStatus('all');
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          </div>
        ) : (
          <TableScroll className="max-h-[38rem] rounded-none border-0">
            <Table density="default">
              <TableHead>
                <TableRow>
                  <TableHeaderCell className="w-10">
                    <span className="sr-only">Expand</span>
                  </TableHeaderCell>
                  <TableHeaderCell>Fact key</TableHeaderCell>
                  <TableHeaderCell>Approved value</TableHeaderCell>
                  <TableHeaderCell numeric>Rev</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Authority</TableHeaderCell>
                  <TableHeaderCell>Attested</TableHeaderCell>
                  <TableHeaderCell>Effective</TableHeaderCell>
                  <TableHeaderCell className="text-right">Action</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((view) => (
                  <FactRows
                    key={String(view.key)}
                    view={view}
                    conflicts={conflictsByKey.get(String(view.key)) ?? []}
                    open={expanded.has(String(view.key))}
                    onToggle={() => toggle(String(view.key))}
                    onRevoke={onRevoke}
                    canRevoke={canRevoke}
                    busy={busy}
                  />
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        )}
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Status legend" description="What each badge in the table means.">
          <LifecycleLegend used={usedLifecycles} />
        </SectionCard>

        <SectionCard
          title="Open policy tasks"
          description="The first-class unknown. Shoppers are asking; nobody has written the answer down yet."
          provenance="scenario"
          provenanceDetail="Seeded corpus"
        >
          {model.openPolicyTasks.length === 0 ? (
            <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
              No open policy tasks. Every fact key the knowledge base binds to has an answer on
              record.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {model.openPolicyTasks.map((task) => (
                <li
                  key={String(task.id)}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-warn-line bg-warn-soft/50 px-3 py-2"
                >
                  <Mono className="text-[0.8125rem]">{String(task.factKey)}</Mono>
                  <Badge variant="warn">awaiting an answer</Badge>
                  <span className="text-xs text-ink-subtle">
                    opened {formatDate(task.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <DesignNote title="Why the history is trustworthy">
        Fact revisions are insert-only: once <Mono>(key, revision)</Mono> is written it can
        never be edited, only superseded by a higher revision. That is what makes the history
        below the actual record rather than a best-effort reconstruction — and it is why a
        pinned <Mono>FactRef</Mono> in a compiled version cannot quietly change meaning
        underneath a deployed bot.
      </DesignNote>
    </div>
  );
}

// ═══════════════════════════ one key: summary row + history row ═══════════════════════════

function FactRows({
  view,
  conflicts,
  open,
  onToggle,
  onRevoke,
  canRevoke,
  busy,
}: {
  view: FactKeyView;
  conflicts: readonly Conflict[];
  open: boolean;
  onToggle: () => void;
  onRevoke: (fact: PolicyFact) => void;
  canRevoke: boolean;
  busy: boolean;
}) {
  const regionId = `fact-history-${String(view.key).replace(/[^a-z0-9]+/gi, '-')}`;
  const shown = view.current ?? view.latest;
  const provenance = shown ? describeProvenance(shown.fact.provenance) : null;

  return (
    <>
      <TableRow className={cn(conflicts.length > 0 && 'bg-danger-soft/40')}>
        <TableCell className="w-10 align-top">
          {view.revisions.length > 0 ? (
            <RowDisclosure
              open={open}
              controls={regionId}
              onToggle={onToggle}
              label={`${open ? 'Hide' : 'Show'} revision history for ${String(view.key)}`}
            />
          ) : null}
        </TableCell>

        <TableCell nowrap className="align-top">
          <Mono className="text-[0.8125rem] font-medium">{String(view.key)}</Mono>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {view.revisions.length > 1 ? (
              <Badge variant="outline">{view.revisions.length} revisions</Badge>
            ) : null}
            {conflicts.length > 0 ? (
              <Badge variant="danger" dot>
                {conflicts.length === 1 ? '1 conflict' : `${conflicts.length} conflicts`}
              </Badge>
            ) : null}
            {view.requiredByArticleIds.length > 0 ? (
              <Badge variant="neutral">
                {view.requiredByArticleIds.length === 1
                  ? 'used by 1 article'
                  : `used by ${view.requiredByArticleIds.length} articles`}
              </Badge>
            ) : null}
          </div>
        </TableCell>

        <TableCell className="min-w-[16rem] max-w-[26rem] align-top">
          {shown ? (
            <>
              <span
                className={cn(
                  'text-[0.8125rem] leading-relaxed',
                  view.current ? 'text-ink' : 'text-ink-subtle line-through'
                )}
              >
                {describeFactValue(shown.fact.value)}
              </span>
              <div className="mt-1">
                <Muted>{FACT_VALUE_TYPE_LABEL[shown.fact.value.type]}</Muted>
              </div>
            </>
          ) : (
            <span className="text-[0.8125rem] text-ink-subtle">
              No revision on record — open policy task only.
            </span>
          )}
        </TableCell>

        <TableCell numeric className="align-top">
          {shown ? shown.fact.revision : '—'}
        </TableCell>

        <TableCell nowrap className="align-top">
          {shown ? <LifecycleBadge lifecycle={shown.lifecycle} /> : <Badge variant="warn">Unknown</Badge>}
        </TableCell>

        <TableCell className="max-w-[18rem] align-top">
          {provenance ? (
            <>
              <ProvenanceChip kind={provenance.kind} />
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                {provenance.reference}
              </p>
            </>
          ) : (
            <span className="text-xs text-ink-subtle">—</span>
          )}
        </TableCell>

        <TableCell nowrap className="align-top">
          {shown ? (
            <>
              <div className="text-[0.8125rem] text-ink">
                {actorLabel(String(shown.fact.createdBy))}
              </div>
              <Muted>{formatDate(shown.fact.createdAt)}</Muted>
            </>
          ) : (
            <span className="text-xs text-ink-subtle">—</span>
          )}
        </TableCell>

        <TableCell nowrap className="align-top">
          {shown ? (
            <span className="tabular text-xs text-ink-muted">
              {formatEffectiveRange(shown.fact.effectiveFrom, shown.fact.effectiveTo)}
            </span>
          ) : (
            <span className="text-xs text-ink-subtle">—</span>
          )}
        </TableCell>

        <TableCell className="text-right align-top">
          {shown && shown.lifecycle !== 'revoked' ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || !canRevoke}
              onClick={() => onRevoke(shown.fact)}
              leadingIcon={<CircleSlash />}
              className="text-danger-ink hover:bg-danger-soft"
            >
              Revoke
            </Button>
          ) : shown ? (
            <Badge variant="danger">revoked</Badge>
          ) : null}
        </TableCell>
      </TableRow>

      {open && view.revisions.length > 0 ? (
        <TableRow className="bg-surface-2/40">
          <TableCell colSpan={9} className="p-0">
            <div id={regionId} className="animate-fade-in px-4 py-4">
              <RevisionHistory view={view} />
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function Muted({ children }: { children: React.ReactNode }) {
  return <span className="text-xs text-ink-subtle">{children}</span>;
}

function RevisionHistory({ view }: { view: FactKeyView }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
        {view.revisions.length === 1
          ? 'One revision on record.'
          : `${view.revisions.length} revisions on record, newest first. Nothing here was edited — each row is a separate insert.`}
      </p>

      <ol className="flex flex-col gap-3">
        {view.revisions.map((rev) => {
          const p = describeProvenance(rev.fact.provenance);
          return (
            <li key={String(rev.fact.id)}>
              <DetailPanel
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="normal-case tracking-normal">
                      Revision {rev.fact.revision}
                    </span>
                    <LifecycleBadge lifecycle={rev.lifecycle} />
                    {rev.isCurrent ? <Badge variant="accent">resolves now</Badge> : null}
                    {rev.inDeployedVersion ? (
                      <Badge variant="outline">in deployed version</Badge>
                    ) : null}
                    {rev.supersededByRevision !== null ? (
                      <Badge variant="neutral">
                        superseded by revision {rev.supersededByRevision}
                      </Badge>
                    ) : null}
                  </span>
                }
              >
                <p className="text-[0.8125rem] leading-relaxed text-ink">
                  {describeFactValue(rev.fact.value)}
                </p>
                <div className="mt-3">
                  <KeyValueList
                    density="compact"
                    items={[
                      { id: 'id', label: 'Fact id', value: String(rev.fact.id), mono: true },
                      {
                        id: 'authority',
                        label: 'Authority',
                        value: (
                          <span className="flex flex-col gap-1">
                            <ProvenanceChip kind={p.kind} />
                            <span className="text-[0.8125rem] leading-relaxed text-ink-muted">
                              {p.reference}
                            </span>
                          </span>
                        ),
                      },
                      ...(p.attestedBy
                        ? [
                            {
                              id: 'attested',
                              label: 'Attested by',
                              value: `${actorLabel(p.attestedBy)} · ${formatDateTime(p.attestedAt)}`,
                            },
                          ]
                        : []),
                      {
                        id: 'effective',
                        label: 'Effective',
                        value: formatEffectiveRange(rev.fact.effectiveFrom, rev.fact.effectiveTo),
                      },
                      {
                        id: 'written',
                        label: 'Written',
                        value: `${formatDateTime(rev.fact.createdAt)} by ${actorLabel(String(rev.fact.createdBy))}`,
                      },
                      {
                        id: 'hash',
                        label: 'Value hash',
                        value: String(rev.fact.valueHash),
                        mono: true,
                      },
                    ]}
                  />
                </div>
              </DetailPanel>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
