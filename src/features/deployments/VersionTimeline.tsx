'use client';

/**
 * Every immutable version, newest first, with its parent lineage drawn.
 *
 * The rail is not decoration. `BrainVersion` is insert-only and carries `parentVersionId`, so
 * the graph below is the actual ancestry of the deployed brain — and because nothing is ever
 * deleted or relabelled, a rollback appears here as one more node pointed at, not as a hole
 * where the rolled-back version used to be.
 *
 * Lineage branches whenever two patches compile against the same base. When a node's parent
 * is not the node directly beneath it, the row says so explicitly rather than letting the
 * rail imply a sequence that does not exist.
 */

import * as React from 'react';
import { CornerDownRight, GitBranch, History, Undo2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/shell/SectionCard';
import type { BrainVersion } from '@/core/types';
import { formatRelativeTime, formatTimestamp } from '@/lib/workspace/format';
import { HashChip } from './atoms';
import { actorName, versionLabel, type LineageNode } from './lib/model';

export interface VersionTimelineProps {
  nodes: LineageNode[];
  now: number;
  canRollback: boolean;
  onCompare(version: BrainVersion): void;
  onRollback(version: BrainVersion): void;
}

export function VersionTimeline({
  nodes,
  now,
  canRollback,
  onCompare,
  onRollback,
}: VersionTimelineProps) {
  return (
    <SectionCard
      icon={<History />}
      title="Version timeline"
      // The count lives in the description rather than a header badge: a shrink-0 badge in
      // the header slot truncates the title at 320px, and this card is in the narrow column.
      description={`${nodes.length} version${nodes.length === 1 ? '' : 's'}, insert-only. A version is never edited, relabelled or removed — which is why the history below can be read as evidence rather than as a summary someone maintained.`}
      provenance="executed"
      provenanceDetail="Read from the immutable version table in this browser's workspace store."
    >
      <ol className="flex flex-col">
        {nodes.map((node, i) => {
          const next = nodes[i + 1];
          const parentIsNext =
            next !== undefined &&
            node.version.parentVersionId !== null &&
            String(next.version.id) === String(node.version.parentVersionId);
          return (
            <TimelineRow
              key={String(node.version.id)}
              node={node}
              parentIsNext={parentIsNext}
              now={now}
              canRollback={canRollback}
              onCompare={onCompare}
              onRollback={onRollback}
            />
          );
        })}
      </ol>
    </SectionCard>
  );
}

function TimelineRow({
  node,
  parentIsNext,
  now,
  canRollback,
  onCompare,
  onRollback,
}: {
  node: LineageNode;
  parentIsNext: boolean;
  now: number;
  canRollback: boolean;
  onCompare(version: BrainVersion): void;
  onRollback(version: BrainVersion): void;
}) {
  const { version } = node;

  return (
    <li className="flex min-w-0 gap-3">
      <div aria-hidden="true" className="flex w-4 shrink-0 flex-col items-center pt-1.5">
        <span
          className={cn(
            'size-2.5 shrink-0 rounded-full border-2',
            node.isLive
              ? 'border-ok bg-ok'
              : node.isCandidate
                ? 'border-accent bg-accent'
                : node.wasLive
                  ? 'border-line-strong bg-surface-3'
                  : 'border-line-strong bg-surface'
          )}
        />
        {node.isLast ? null : <span className="w-px flex-1 bg-line" />}
      </div>

      <div className={cn('flex min-w-0 flex-1 flex-col gap-2', node.isLast ? 'pb-0' : 'pb-6')}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <h3 className="min-w-0 break-words text-sm font-semibold tracking-tight text-ink">
            {versionLabel(version)}
          </h3>
          {node.isLive ? (
            <Badge variant="ok" size="sm" dot>
              Live
            </Badge>
          ) : null}
          {node.isCandidate ? (
            <Badge variant="accent" size="sm" dot>
              Attached candidate
            </Badge>
          ) : null}
          {!node.isLive && node.wasLive ? (
            <Badge variant="neutral" size="sm">
              Was live
            </Badge>
          ) : null}
          {version.parentVersionId === null ? (
            <Badge variant="outline" size="sm">
              Root
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <HashChip value={String(version.id)} chars={14} label="version id" />
          <HashChip value={String(version.manifestHash)} chars={12} label="manifest hash" />
        </div>

        {version.note.trim().length > 0 ? (
          <p className="break-words text-[0.8125rem] leading-relaxed text-ink-muted">
            {version.note}
          </p>
        ) : null}

        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
          <span title={formatTimestamp(String(version.createdAt))} className="tabular">
            {formatRelativeTime(String(version.createdAt), now)}
          </span>
          <span aria-hidden="true">·</span>
          <span>{actorName(String(version.createdBy))}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular">
            {version.manifest.articles.length} articles, {version.manifest.facts.length} facts
          </span>
          {version.compiledFromPatch ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular font-mono text-[0.6875rem]">
                compiled from {String(version.compiledFromPatch.patchId)} @rev
                {version.compiledFromPatch.patchRevision}
              </span>
            </>
          ) : (
            <>
              <span aria-hidden="true">·</span>
              <span>seeded, not compiled from a patch</span>
            </>
          )}
        </p>

        {version.parentVersionId !== null && !parentIsNext ? (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle">
            <GitBranch aria-hidden="true" className="size-3.5 shrink-0" />
            <span>Branches from</span>
            <span className="text-ink-muted">{versionLabel(node.parent)}</span>
            <HashChip
              value={String(version.parentVersionId)}
              chars={12}
              label="parent version id"
            />
          </p>
        ) : version.parentVersionId !== null ? (
          <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
            <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0" />
            <span>Parent is the version below.</span>
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => onCompare(version)}>
            {node.isLive ? 'Compare against this' : 'Compare with live'}
          </Button>
          {!node.isLive && node.wasLive && canRollback ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Undo2 />}
              onClick={() => onRollback(version)}
            >
              Roll back to this
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}
