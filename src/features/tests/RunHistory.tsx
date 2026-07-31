'use client';

import * as React from 'react';
import { History } from 'lucide-react';
import type { BrainVersion, EvalRun, EvalSuiteVersion } from '@/core/types';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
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
import { HashChip, formatTime } from './atoms';
import { labelSnapshot, runsNewestFirst, suiteVersionForRun } from './view-model';

export interface RunHistoryProps {
  runs: EvalRun[];
  versions: BrainVersion[];
  suiteVersions: EvalSuiteVersion[];
  selectedRunId: string | null;
  onSelectRun(id: string): void;
}

export function RunHistory({
  runs,
  versions,
  suiteVersions,
  selectedRunId,
  onSelectRun,
}: RunHistoryProps) {
  if (runs.length === 0) {
    return (
      <EmptyState
        icon={<History />}
        title="No runs recorded yet"
        description="Every evaluation is written once and never edited. When runs exist they appear here with the exact version pair, suite version and engine versions they were produced under."
      />
    );
  }

  const ordered = runsNewestFirst(runs);

  return (
    <SectionCard
      icon={<History />}
      title="Run history"
      description="Runs are insert-only. A run names the exact pair of immutable versions, the frozen suite version and the engine versions it executed under, so any row here can be re-derived rather than trusted."
      provenance="executed"
      flush
    >
      <TableScroll className="rounded-none border-0 border-t border-line">
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Run at</TableHeaderCell>
              <TableHeaderCell className="min-w-[16rem]">Version pair</TableHeaderCell>
              <TableHeaderCell>Suite</TableHeaderCell>
              <TableHeaderCell>Engine</TableHeaderCell>
              <TableHeaderCell numeric>Base</TableHeaderCell>
              <TableHeaderCell numeric>Candidate</TableHeaderCell>
              <TableHeaderCell>Outcome</TableHeaderCell>
              <TableHeaderCell><span className="sr-only">Open</span></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {ordered.map((run) => {
              const base = labelSnapshot(run.base, versions);
              const candidate = labelSnapshot(run.candidate, versions);
              const suiteVersion = suiteVersionForRun(run, suiteVersions);
              const regressions = run.summary.regressedScenarioIds.length;
              const selected = String(run.id) === selectedRunId;
              return (
                <TableRow key={String(run.id)} selected={selected}>
                  <TableCell nowrap className="tabular text-ink-muted">
                    {formatTime(String(run.createdAt))}
                  </TableCell>
                  <TableCell>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-ink">
                        {base.label}
                        <span className="mx-1.5 text-ink-subtle">→</span>
                        {run.candidate ? candidate.label : <span className="text-ink-subtle">no candidate</span>}
                      </span>
                      <span className="flex flex-wrap items-center gap-1">
                        <HashChip value={base.manifestHash} chars={10} label="base manifest hash" />
                        {run.candidate ? (
                          <HashChip value={candidate.manifestHash} chars={10} label="candidate manifest hash" />
                        ) : null}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell nowrap>
                    <span className="flex flex-col gap-0.5">
                      <span className="tabular text-ink-muted">
                        {suiteVersion ? `rev ${suiteVersion.revision}` : 'unknown revision'}
                      </span>
                      <HashChip value={String(run.suiteContentHash)} chars={10} label="suite content hash" />
                    </span>
                  </TableCell>
                  <TableCell nowrap className="font-mono text-[0.6875rem] text-ink-subtle">
                    <span className="flex flex-col">
                      <span>{run.engine.retriever}</span>
                      <span>{run.engine.renderer}</span>
                      <span>{run.engine.assertions}</span>
                    </span>
                  </TableCell>
                  <TableCell numeric nowrap>
                    {run.summary.basePassCount}/{run.summary.totalScenarios}
                  </TableCell>
                  <TableCell numeric nowrap>
                    {run.candidate
                      ? `${run.summary.candidatePassCount}/${run.summary.totalScenarios}`
                      : '—'}
                  </TableCell>
                  <TableCell nowrap>
                    {!run.candidate ? (
                      <Badge variant="outline" size="sm">
                        Baseline only
                      </Badge>
                    ) : regressions > 0 ? (
                      <Badge variant="danger" size="sm" dot>
                        {regressions} regression{regressions === 1 ? '' : 's'} — blocked
                      </Badge>
                    ) : (
                      <Badge variant="ok" size="sm" dot>
                        No regressions
                        {run.summary.fixedScenarioIds.length > 0
                          ? ` · ${run.summary.fixedScenarioIds.length} fixed`
                          : ''}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell nowrap>
                    <Button
                      variant={selected ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => onSelectRun(String(run.id))}
                      className={cn(selected && 'pointer-events-none')}
                    >
                      {selected ? 'Shown' : 'Open'}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableScroll>
    </SectionCard>
  );
}
