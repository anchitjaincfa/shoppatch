'use client';

/**
 * The provenance sources — where the facts came from.
 *
 * Includes the honest note about what v1 deliberately does NOT do: it never fetches a URL.
 * Content is uploaded or pasted, and it is treated as untrusted reference material for a
 * human to read, never as instructions and never as a value the renderer can reach.
 */

import * as React from 'react';
import { FileStack, ShieldAlert, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { SectionCard } from '@/components/shell/SectionCard';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/Table';
import type { KnowledgeModel } from '../lib/derive';
import { actorLabel, describeFactValue, formatDate } from '../lib/format';
import { DesignNote, Mono, ProvenanceChip } from './chrome';

export function SourcesTab({ model }: { model: KnowledgeModel }) {
  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Approved documents and commerce records"
        description="Each source is uploaded or pasted content that a named person put on file. The facts column is the set of ledger revisions that cite it."
        provenance="scenario"
        provenanceDetail="Seeded corpus for Northwind Supply"
        icon={<FileStack />}
        flush
      >
        {model.sources.length === 0 ? (
          <div className="p-4">
            <EmptyState
              size="sm"
              icon={<FileStack />}
              title="No sources on file"
              description="Facts can still be attested directly by a named person, but a document or commerce record is the stronger authority."
            />
          </div>
        ) : (
          <TableScroll className="max-h-[34rem] rounded-none border-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Source</TableHeaderCell>
                  <TableHeaderCell>Kind</TableHeaderCell>
                  <TableHeaderCell>What it contains</TableHeaderCell>
                  <TableHeaderCell>Supports</TableHeaderCell>
                  <TableHeaderCell>Added</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {model.sources.map(({ source, facts, liveFactCount }) => (
                  <TableRow key={String(source.id)}>
                    <TableCell className="min-w-[14rem] max-w-[20rem] align-top">
                      <p className="text-[0.8125rem] font-medium leading-snug text-ink">
                        {source.label}
                      </p>
                      <Mono className="mt-1 block text-[0.6875rem] text-ink-subtle">
                        {String(source.id)}
                      </Mono>
                    </TableCell>
                    <TableCell nowrap className="align-top">
                      <ProvenanceChip kind={source.kind} />
                    </TableCell>
                    <TableCell className="min-w-[20rem] max-w-[32rem] align-top">
                      <p className="text-xs leading-relaxed text-ink-muted">{source.detail}</p>
                    </TableCell>
                    <TableCell className="min-w-[14rem] align-top">
                      {facts.length === 0 ? (
                        <span className="text-xs text-ink-subtle">No facts cite this yet</span>
                      ) : (
                        <ul className="flex flex-col gap-1.5">
                          {facts.map((fact) => (
                            <li key={String(fact.id)} className="flex flex-col gap-0.5">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <Mono className="text-[0.6875rem]">{String(fact.key)}</Mono>
                                <Badge variant="outline">r{fact.revision}</Badge>
                              </span>
                              <span className="line-clamp-1 text-[0.6875rem] text-ink-subtle">
                                {describeFactValue(fact.value)}
                              </span>
                            </li>
                          ))}
                          <li className="pt-0.5 text-[0.6875rem] text-ink-subtle">
                            {liveFactCount} currently approved
                          </li>
                        </ul>
                      )}
                    </TableCell>
                    <TableCell nowrap className="align-top">
                      <div className="text-[0.8125rem] text-ink">
                        {actorLabel(String(source.addedBy))}
                      </div>
                      <span className="text-xs text-ink-subtle">{formatDate(source.addedAt)}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        )}
      </SectionCard>

      <SectionCard
        title="Merchant attestations"
        description="Facts with no document behind them — a named person put their name on the answer instead. Weaker authority than a document, and shown as such."
        icon={<UserCheck />}
      >
        {model.attestations.length === 0 ? (
          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            No facts rest on a bare attestation. Everything the bot can say points at a document
            or a commerce record.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {model.attestations.map(({ actorId, facts }) => (
              <li key={actorId} className="rounded-lg border border-line bg-surface-2/60 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[0.8125rem] font-medium text-ink">{actorLabel(actorId)}</p>
                  <Mono className="text-[0.6875rem] text-ink-subtle">{actorId}</Mono>
                  <Badge variant="neutral">
                    {facts.length === 1 ? '1 fact' : `${facts.length} facts`}
                  </Badge>
                </div>
                <ul className="mt-2 flex flex-col gap-2">
                  {facts.map((fact) => (
                    <li key={String(fact.id)} className="flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Mono className="text-[0.6875rem]">{String(fact.key)}</Mono>
                        <Badge variant="outline">r{fact.revision}</Badge>
                      </span>
                      <span className="text-xs leading-relaxed text-ink-muted">
                        {fact.provenance.kind === 'merchant_attestation'
                          ? fact.provenance.note
                          : describeFactValue(fact.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <DesignNote title="What v1 deliberately does not do">
        <p>
          ShopPatch never fetches an arbitrary URL. There is no &ldquo;point us at your policy
          page&rdquo; button, because a server-side fetcher pointed at a user-supplied address
          is a server-side request forgery primitive, and a document pulled from the open web
          is hostile input that would then sit one prompt away from the answer path.
        </p>
        <p className="mt-2">
          Source content is uploaded or pasted, stored as untrusted reference material for a
          human to read, and never parsed into a fact automatically. A person reads it and
          attests the value; the document is the citation, not the extractor.
        </p>
      </DesignNote>

      <div className="flex items-start gap-3 rounded-lg border border-line bg-surface-2/50 px-4 py-3">
        <ShieldAlert aria-hidden="true" className="mt-px size-[1.05rem] shrink-0 text-ink-subtle" />
        <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
          Nothing in the source detail column can reach a shopper. Source text is display-only
          on this screen — the trusted renderer can emit reviewed copy and resolved fact values,
          and has no operation that turns an arbitrary string into a rendered segment.
        </p>
      </div>
    </div>
  );
}
