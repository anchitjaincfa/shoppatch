'use client';

import * as React from 'react';
import { CircleDot, ExternalLink, Inbox } from 'lucide-react';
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
import { cn } from '@/lib/cn';
import type { GapCluster, Patch, PolicyTask } from '@/core/types';
import { POLICY_TASK_FILTERS, shortDateTime, type PolicyTaskFilter } from './model';

export interface PolicyTasksProps {
  tasks: readonly PolicyTask[];
  patches: readonly Patch[];
  clusters: readonly GapCluster[];
  onOpenPatch: (id: Patch['id']) => void;
}

const STATUS_TONE: Record<PolicyTask['status'], 'warn' | 'ok' | 'neutral'> = {
  open: 'warn',
  answered: 'ok',
  dismissed: 'neutral',
};

/**
 * THE UNKNOWN QUEUE.
 *
 * Every row here is somebody having said "I don't know yet" instead of inventing an answer,
 * which is the outcome this product is built to make easy. So the tab reads as a work queue
 * with a legitimate backlog, not as a list of failures — while a task is open the bot keeps
 * abstaining, and abstaining is the correct behaviour, not a degraded one.
 */
export function PolicyTasks({ tasks, patches, clusters, onOpenPatch }: PolicyTasksProps) {
  const [filter, setFilter] = React.useState<PolicyTaskFilter>('open');

  const counts = React.useMemo(() => {
    const c: Record<PolicyTaskFilter, number> = {
      open: 0,
      answered: 0,
      dismissed: 0,
      all: tasks.length,
    };
    for (const t of tasks) c[t.status] += 1;
    return c;
  }, [tasks]);

  const visible = filter === 'all' ? tasks : tasks.filter((t) => t.status === filter);
  const patchById = new Map(patches.map((p) => [String(p.id), p]));
  const clusterById = new Map(clusters.map((c) => [String(c.id), c]));

  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        icon={<CircleDot />}
        title="“I don’t know yet” is a finished answer"
        description="What happens to a fact nobody has authorized."
        provenance="executed"
        provenanceDetail="Tasks opened by this workspace, read from the local store."
      >
        <p className="max-w-3xl text-[0.8125rem] leading-relaxed text-ink-muted">
          Marking a fact unknown opens a task here and leaves the patch awaiting facts. The bot
          goes on saying it does not know, which is the honest reply while the answer genuinely
          does not exist. Nothing in ShopPatch escalates, nags or degrades because a task is open:
          the queue exists so the question reaches whoever can answer it, not to pressure anyone
          into filling a box.
        </p>
      </SectionCard>

      <div
        role="group"
        aria-label="Filter policy tasks by status"
        className="flex flex-wrap items-center gap-1.5"
      >
        {POLICY_TASK_FILTERS.map((f) => {
          const active = filter === f.value;
          return (
            <button
              key={f.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f.value)}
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
          title={filter === 'open' ? 'No open policy tasks' : 'Nothing here'}
          description="A task appears the moment somebody marks a required fact unknown rather than guessing at it."
          footnote="An empty open queue is not the goal. An accurate one is."
        />
      ) : (
        <TableScroll>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Fact key</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Assigned to</TableHeaderCell>
                <TableHeaderCell className="min-w-[14rem]">Raised by</TableHeaderCell>
                <TableHeaderCell>Opened</TableHeaderCell>
                <TableHeaderCell>
                  <span className="sr-only">Open patch</span>
                </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((task) => {
                const patch = task.raisedByPatchId
                  ? (patchById.get(String(task.raisedByPatchId)) ?? null)
                  : null;
                const cluster = task.raisedByClusterId
                  ? (clusterById.get(String(task.raisedByClusterId)) ?? null)
                  : null;
                return (
                  <TableRow key={String(task.id)}>
                    <TableCell>
                      <code className="font-mono text-[0.75rem] text-ink">{String(task.factKey)}</code>
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_TONE[task.status]}>{task.status}</Badge>
                    </TableCell>
                    <TableCell>
                      {task.assignedTo ? (
                        <span className="text-ink-muted">{String(task.assignedTo)}</span>
                      ) : (
                        <span className="text-ink-subtle">unassigned</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="min-w-0 break-words text-ink-muted">
                        {cluster ? cluster.label : 'a patch'}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="whitespace-nowrap text-ink-muted">
                        {shortDateTime(task.createdAt)}
                      </span>
                    </TableCell>
                    <TableCell>
                      {patch ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          trailingIcon={<ExternalLink />}
                          onClick={() => onOpenPatch(patch.id)}
                        >
                          Open patch
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableScroll>
      )}
    </div>
  );
}
