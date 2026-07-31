'use client';

/**
 * Two append-only logs, as tabs.
 *
 * The transition log is the authoritative record of what shipped: one row per compare-and-swap,
 * naming both generations, both version pointers, and the patch and evaluation run that
 * authorised the move. The audit log is broader — every write the store performed.
 *
 * The audit tab is labelled honestly for what it is in this demo: a workflow demonstration
 * stored in this browser. It is not tamper-proof and not compliance-grade, and saying so is
 * cheaper than having someone discover it.
 */

import * as React from 'react';
import { ArrowRight, ScrollText, Shield } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { SectionCard } from '@/components/shell/SectionCard';
import type { AuditEvent, BrainVersion, DeploymentTransition } from '@/core/types';
import { formatTimestamp, humanizeAction } from '@/lib/workspace/format';
import { CommandBadge, DesignNote, HashChip } from './atoms';
import { actorName, movedPrimary, transitionsNewestFirst, versionById, versionLabel } from './lib/model';

export interface HistoryPanelProps {
  transitions: readonly DeploymentTransition[];
  audit: readonly AuditEvent[];
  versions: readonly BrainVersion[];
}

export function HistoryPanel({ transitions, audit, versions }: HistoryPanelProps) {
  return (
    <SectionCard
      icon={<ScrollText />}
      title="History"
      description="Both logs are append-only. Neither is edited when something is rolled back — a rollback adds a row, it does not remove one."
      provenance="executed"
      provenanceDetail="Read from the transition and audit tables in this browser's workspace store."
      flush
    >
      <div className="px-5 py-4">
        <Tabs defaultValue="transitions" variant="underline">
          <TabsList aria-label="Deployment history">
            <TabsTrigger value="transitions" count={transitions.length}>
              Transitions
            </TabsTrigger>
            <TabsTrigger value="audit" count={audit.length}>
              Audit
            </TabsTrigger>
          </TabsList>

          <TabsContent value="transitions">
            <TransitionTable transitions={transitions} versions={versions} />
          </TabsContent>

          <TabsContent value="audit">
            <AuditTable audit={audit} />
          </TabsContent>
        </Tabs>
      </div>
    </SectionCard>
  );
}

function TransitionTable({
  transitions,
  versions,
}: {
  transitions: readonly DeploymentTransition[];
  versions: readonly BrainVersion[];
}) {
  if (transitions.length === 0) {
    return (
      <EmptyState
        size="sm"
        icon={<ScrollText />}
        title="No transitions recorded"
        description="The deployment is still in its seeded starting state. Every preview, stage, promotion and rollback from here on appends a row."
      />
    );
  }

  const rows = transitionsNewestFirst(transitions);

  return (
    <div className="flex flex-col gap-3">
      <TableScroll className="max-h-[30rem]">
        <Table density="compact">
          <TableHead>
            <TableRow>
              <TableHeaderCell>When</TableHeaderCell>
              <TableHeaderCell>Command</TableHeaderCell>
              <TableHeaderCell numeric>Generation</TableHeaderCell>
              <TableHeaderCell className="min-w-[18rem]">Primary pointer</TableHeaderCell>
              <TableHeaderCell className="min-w-[12rem]">Authorised by</TableHeaderCell>
              <TableHeaderCell>Actor</TableHeaderCell>
              <TableHeaderCell className="min-w-[10rem]">Idempotency key</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((t) => (
              <TableRow key={String(t.id)}>
                <TableCell nowrap className="tabular text-ink-muted">
                  {formatTimestamp(String(t.createdAt))}
                </TableCell>
                <TableCell nowrap>
                  <CommandBadge command={t.command} />
                </TableCell>
                <TableCell numeric nowrap>
                  {t.fromGeneration} → {t.toGeneration}
                </TableCell>
                <TableCell>
                  {movedPrimary(t) ? (
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="text-ink-muted">
                        {versionLabel(versionById(versions, t.fromPrimaryVersionId))}
                      </span>
                      <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 text-ink-subtle" />
                      <span className="font-medium text-ink">
                        {versionLabel(versionById(versions, t.toPrimaryVersionId))}
                      </span>
                    </span>
                  ) : (
                    <span className="text-ink-subtle">
                      unchanged — {versionLabel(versionById(versions, t.toPrimaryVersionId))}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  {t.patchId || t.evalRunId ? (
                    <span className="flex min-w-0 flex-col gap-0.5 font-mono text-[0.6875rem] text-ink-muted">
                      {t.patchId ? <span>patch {String(t.patchId)}</span> : null}
                      {t.evalRunId ? <span>run {String(t.evalRunId)}</span> : null}
                    </span>
                  ) : (
                    <span className="text-xs text-ink-subtle">—</span>
                  )}
                </TableCell>
                <TableCell nowrap className="text-ink-muted">
                  {actorName(String(t.actor))}
                </TableCell>
                <TableCell>
                  <HashChip value={String(t.idempotencyKey)} chars={10} label="idempotency key" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableScroll>

      <DesignNote title="Why preview and stage appear here">
        Every deployment command is a compare-and-swap on the same generation counter, so a
        preview that changed no pointer is still a transition. Reading only the rows where the
        pointer moved gives you the shipping history; reading all of them gives you the sequence
        of intent that produced it.
      </DesignNote>
    </div>
  );
}

function AuditTable({ audit }: { audit: readonly AuditEvent[] }) {
  if (audit.length === 0) {
    return (
      <EmptyState
        size="sm"
        icon={<Shield />}
        title="No audit rows yet"
        description="The store writes an audit row for every mutation it accepts."
      />
    );
  }

  const rows = [...audit].reverse().slice(0, 200);

  return (
    <div className="flex flex-col gap-3">
      <DesignNote title="What this log is, and what it is not">
        This is a <strong className="font-semibold text-ink">workflow demonstration stored on
        this device</strong>, in your browser&apos;s IndexedDB. It shows the shape of the record
        the product keeps — actor, action, object, and a content hash before and after. It is{' '}
        <strong className="font-semibold text-ink">not tamper-proof and not compliance-grade</strong>:
        anything with access to this browser profile can edit or delete it, there is no append-only
        storage behind it, no signing key, and no external witness. Treat it as a design artefact,
        not as evidence.
      </DesignNote>

      <TableScroll className="max-h-[30rem]">
        <Table density="compact">
          <TableHead>
            <TableRow>
              <TableHeaderCell>When</TableHeaderCell>
              <TableHeaderCell>Action</TableHeaderCell>
              <TableHeaderCell className="min-w-[12rem]">Object</TableHeaderCell>
              <TableHeaderCell>Actor</TableHeaderCell>
              <TableHeaderCell className="min-w-[14rem]">Content hash</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((event) => (
              <TableRow key={event.id}>
                <TableCell nowrap className="tabular text-ink-muted">
                  {formatTimestamp(String(event.createdAt))}
                </TableCell>
                <TableCell nowrap>
                  <Badge variant="outline" size="sm">
                    {humanizeAction(event.action)}
                  </Badge>
                </TableCell>
                <TableCell>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs text-ink-muted">{event.objectType}</span>
                    <code className="break-all font-mono text-[0.6875rem] text-ink-subtle">
                      {event.objectId}
                    </code>
                  </span>
                </TableCell>
                <TableCell nowrap className="text-ink-muted">
                  {actorName(String(event.actor))}
                </TableCell>
                <TableCell>
                  <span className="flex flex-wrap items-center gap-1">
                    {event.beforeHash ? (
                      <HashChip value={String(event.beforeHash)} chars={8} label="before hash" />
                    ) : (
                      <span className="text-[0.6875rem] text-ink-subtle">new</span>
                    )}
                    <ArrowRight aria-hidden="true" className="size-3 shrink-0 text-ink-subtle" />
                    {event.afterHash ? (
                      <HashChip value={String(event.afterHash)} chars={8} label="after hash" />
                    ) : (
                      <span className="text-[0.6875rem] text-ink-subtle">gone</span>
                    )}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableScroll>

      {audit.length > rows.length ? (
        <p className="text-xs text-ink-subtle">
          Showing the {rows.length} most recent of {audit.length} rows.
        </p>
      ) : null}
    </div>
  );
}
