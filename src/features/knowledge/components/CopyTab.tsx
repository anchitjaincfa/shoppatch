'use client';

/**
 * The approved copy registry.
 *
 * This is the ONLY place literal shopper-visible text exists in the entire system. Everything
 * else a shopper reads is a value formatted from an authorized fact or a pinned product field.
 * The registry is code-owned and read-only here on purpose: making it merchant-editable would
 * hand back exactly the free-text channel the rest of the architecture spends its effort
 * removing.
 */

import * as React from 'react';
import { Filter, Lock, SearchX, TextQuote } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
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
import { DesignNote, Mono } from './chrome';

export function CopyTab({ model }: { model: KnowledgeModel }) {
  const [query, setQuery] = React.useState('');

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length === 0) return model.copy;
    return model.copy.filter(
      (view) =>
        String(view.copy.id).toLowerCase().includes(q) ||
        view.copy.text.toLowerCase().includes(q) ||
        view.usedBy.some((u) => u.templateName.toLowerCase().includes(q))
    );
  }, [model.copy, query]);

  const unused = model.copy.filter((c) => c.usedBy.length === 0).length;

  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Approved copy"
        description="Reviewed, code-owned text blocks. A merchant selects one by choosing a template; nobody types one from this product."
        provenance="executed"
        provenanceDetail={
          model.versionLabel
            ? `Read from the deployed version (${model.versionLabel})`
            : 'Read from the deployed version'
        }
        icon={<TextQuote />}
        flush
        actions={
          <Badge variant="outline" icon={<Lock aria-hidden="true" className="size-3" />}>
            read-only
          </Badge>
        }
        footer={
          <span>
            {model.counts.copyBlocks} block{model.counts.copyBlocks === 1 ? '' : 's'} in the
            registry
            {unused > 0
              ? ` · ${unused} not referenced by any template in this version`
              : ' · every block is referenced by at least one template'}
            .
          </span>
        }
      >
        <div className="border-b border-line px-4 py-3">
          <Input
            label="Filter"
            placeholder="Copy id, text or template name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leadingIcon={<Filter aria-hidden="true" className="size-3.5" />}
            inputSize="sm"
            containerClassName="min-w-0 sm:max-w-md"
          />
        </div>

        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              size="sm"
              icon={<SearchX />}
              title="No copy blocks match"
              description="Nothing in the registry contains that text."
              action={
                <Button size="sm" variant="secondary" onClick={() => setQuery('')}>
                  Clear filter
                </Button>
              }
            />
          </div>
        ) : (
          <TableScroll className="max-h-[38rem] rounded-none border-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Copy id</TableHeaderCell>
                  <TableHeaderCell>Literal text</TableHeaderCell>
                  <TableHeaderCell>Used by</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map(({ copy, usedBy }) => (
                  <TableRow key={String(copy.id)}>
                    <TableCell nowrap className="align-top">
                      <Mono className="text-[0.8125rem]">{String(copy.id)}</Mono>
                    </TableCell>
                    <TableCell className="min-w-[20rem] max-w-[36rem] align-top">
                      <p className="text-[0.8125rem] leading-relaxed text-ink">
                        <span className="rounded bg-neutral-soft/70 px-1 py-px">{copy.text}</span>
                      </p>
                    </TableCell>
                    <TableCell className="min-w-[13rem] align-top">
                      {usedBy.length === 0 ? (
                        <span className="text-xs text-ink-subtle">
                          no template in this version
                        </span>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {usedBy.map((u) => (
                            <li key={u.templateId} className="flex flex-col gap-0.5">
                              <span className="text-[0.8125rem] text-ink">{u.templateName}</span>
                              <Mono className="text-[0.6875rem] text-ink-subtle">
                                {u.templateId}
                              </Mono>
                            </li>
                          ))}
                        </ul>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        )}
      </SectionCard>

      <DesignNote title="Why this registry is read-only">
        <p>
          Everything a shopper ever reads is either a block on this page or a value formatted
          from an authorized fact or a pinned product field. There is no third source, and there
          is no code path that turns a merchant-supplied string into a rendered segment.
        </p>
        <p className="mt-2">
          Making these editable in-product would restore precisely the risk the rest of the
          architecture removes: an unreviewed sentence reaching a customer with the store&apos;s
          authority behind it. So copy changes ship as code, through review — a slower loop, and
          a deliberate one.
        </p>
      </DesignNote>
    </div>
  );
}
