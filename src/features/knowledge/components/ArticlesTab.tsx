'use client';

/**
 * Articles — and the trade-off that makes them safe.
 *
 * An article in ShopPatch is NOT prose. It is a binding: a reviewed template, plus a decision
 * about which authorized fact fills which slot. The merchant contributes facts and a choice of
 * template; the sentence itself is assembled by the trusted renderer from code-owned copy.
 *
 * That is a real limitation, and it is named on this screen rather than buried: a merchant
 * cannot free-write what the bot says. It is also exactly why an unauthorized policy claim
 * cannot reach a shopper — not because a validator catches it, but because the execution model
 * has no operation that would produce one.
 *
 * The composed preview below is produced by the renderer itself wherever it can be, so the
 * preview cannot flatter the runtime by agreeing with a second implementation of it.
 */

import * as React from 'react';
import {
  BookMarked,
  FileWarning,
  Filter,
  Layers,
  Package,
  SearchX,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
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
import type { RenderNode } from '@/core/types';
import type { ArticleView, KnowledgeModel, PreviewPart, PreviewPartKind } from '../lib/derive';
import { FACT_VALUE_TYPE_LABEL } from '../lib/format';
import { DesignNote, DetailPanel, Mono, RowDisclosure } from './chrome';

type Show = 'all' | 'answerable' | 'blocked';

const PART_STYLE: Record<PreviewPartKind, { chip: string; span: string; label: string }> = {
  copy: {
    chip: 'border-neutral-line bg-neutral-soft text-neutral-ink',
    span: 'bg-neutral-soft/70',
    label: 'Approved copy',
  },
  fact: {
    chip: 'border-accent-line bg-accent-soft text-accent-soft-ink',
    span: 'bg-accent-soft',
    label: 'Authorized fact',
  },
  product: {
    chip: 'border-ok-line bg-ok-soft text-ok-ink',
    span: 'bg-ok-soft',
    label: 'Product field',
  },
  unresolved: {
    chip: 'border-danger-line bg-danger-soft text-danger-ink',
    span: 'bg-danger-soft',
    label: 'Unresolvable',
  },
};

export function ArticlesTab({ model }: { model: KnowledgeModel }) {
  const [query, setQuery] = React.useState('');
  const [show, setShow] = React.useState<Show>('all');
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set());

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return model.articles.filter((view) => {
      if (show === 'answerable' && !view.answerable) return false;
      if (show === 'blocked' && view.answerable) return false;
      if (q.length === 0) return true;
      const haystack = [
        view.article.title,
        view.article.topic,
        ...view.article.keywords,
        ...view.requiredKeys.map(String),
        view.composedText ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [model.articles, query, show]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const blocked = model.counts.unanswerableArticles;

  return (
    <div className="flex flex-col gap-6">
      {blocked > 0 ? (
        <SectionCard
          title="Topics the bot abstains on right now"
          description="These articles are deployed, but at least one fact they bind is missing, revoked or hash-mismatched — so the sentence cannot be completed and the bot declines."
          provenance="executed"
          icon={<FileWarning />}
        >
          <ul className="flex flex-col gap-2">
            {model.articles
              .filter((v) => !v.answerable)
              .map((view) => (
                <li
                  key={String(view.article.id)}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-warn-line bg-warn-soft/50 px-3 py-2"
                >
                  <span className="text-[0.8125rem] font-medium text-ink">
                    {view.article.title}
                  </span>
                  {view.resolutions
                    .filter((r) => r.failure !== null)
                    .map((r) => (
                      <span key={String(r.slot)} className="flex items-center gap-1.5">
                        <Mono className="text-[0.6875rem]">{String(r.key)}</Mono>
                        <Badge variant="danger">{r.failure}</Badge>
                      </span>
                    ))}
                </li>
              ))}
          </ul>
          <p className="mt-3 text-[0.8125rem] leading-relaxed text-ink-muted">
            Abstaining is the designed outcome, not a failure state. The article stays deployed;
            it starts answering again the moment a replacement fact is attested, compiled and
            promoted.
          </p>
        </SectionCard>
      ) : null}

      <SectionCard
        title="Articles"
        description="Each row is a binding of a reviewed template to authorized facts. Expand one to see the template nodes, the slot bindings and the sentence the renderer composes from them."
        provenance="executed"
        provenanceDetail={`Composed against the deployed version${model.versionLabel ? ` (${model.versionLabel})` : ''}`}
        icon={<BookMarked />}
        flush
        actions={
          <span className="hidden whitespace-nowrap text-xs text-ink-subtle sm:inline">
            {rows.length} of {model.articles.length}
          </span>
        }
        footer={
          <span>
            Required fact keys are DERIVED from the bindings, never declared separately — so they
            cannot drift away from what the template actually needs.
          </span>
        }
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-end">
          <Input
            label="Filter"
            placeholder="Title, topic, keyword or fact key…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leadingIcon={<Filter aria-hidden="true" className="size-3.5" />}
            inputSize="sm"
            containerClassName="min-w-0 flex-1"
          />
          <Select
            label="Show"
            selectSize="sm"
            value={show}
            onChange={(e) => setShow(e.target.value as Show)}
            options={[
              { value: 'all', label: 'All articles' },
              { value: 'answerable', label: 'Answerable now' },
              { value: 'blocked', label: 'Currently abstaining' },
            ]}
            containerClassName="sm:w-52"
          />
        </div>

        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              size="sm"
              icon={<SearchX />}
              title="No articles match"
              description="Clear the filter or switch the selector back to all articles."
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setShow('all');
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          </div>
        ) : (
          <TableScroll className="max-h-[40rem] rounded-none border-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell className="w-10">
                    <span className="sr-only">Expand</span>
                  </TableHeaderCell>
                  <TableHeaderCell>Article</TableHeaderCell>
                  <TableHeaderCell>Topic</TableHeaderCell>
                  <TableHeaderCell>Template</TableHeaderCell>
                  <TableHeaderCell>Required facts</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((view) => (
                  <ArticleRows
                    key={String(view.article.id)}
                    view={view}
                    open={expanded.has(String(view.article.id))}
                    onToggle={() => toggle(String(view.article.id))}
                  />
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        )}
      </SectionCard>

      <DesignNote title="The deliberate limitation, stated">
        <p>
          Merchants cannot free-write article prose. They authorize <em>facts</em> and select a
          reviewed template; ShopPatch composes the sentence from code-owned copy plus those
          values. So &ldquo;we also ship to Canada&rdquo; is not something a merchant can type
          into an article — it is a value on{' '}
          <Mono>shipping.international</Mono> or it does not exist.
        </p>
        <p className="mt-2">
          The cost is real: a merchant who wants a differently-worded answer has to wait for a
          new reviewed template rather than editing a text box. The benefit is that an
          unauthorized policy claim has no path to a shopper — not because something catches it
          afterwards, but because the renderer has no operation that turns an arbitrary string
          into shopper-visible text.
        </p>
      </DesignNote>
    </div>
  );
}

// ═══════════════════════════ one article ═══════════════════════════

function ArticleRows({
  view,
  open,
  onToggle,
}: {
  view: ArticleView;
  open: boolean;
  onToggle: () => void;
}) {
  const regionId = `article-detail-${String(view.article.id).replace(/[^a-z0-9]+/gi, '-')}`;

  return (
    <>
      <TableRow className={cn(!view.answerable && 'bg-warn-soft/25')}>
        <TableCell className="w-10 align-top">
          <RowDisclosure
            open={open}
            controls={regionId}
            onToggle={onToggle}
            label={`${open ? 'Hide' : 'Show'} the binding and composed preview for ${view.article.title}`}
          />
        </TableCell>
        <TableCell className="min-w-[15rem] max-w-[24rem] align-top">
          <p className="text-[0.8125rem] font-medium leading-snug text-ink">
            {view.article.title}
          </p>
          <Mono className="mt-1 block text-[0.6875rem] text-ink-subtle">
            {String(view.article.id)}
          </Mono>
        </TableCell>
        <TableCell nowrap className="align-top">
          <Badge variant="outline">{view.article.topic}</Badge>
        </TableCell>
        <TableCell className="min-w-[12rem] align-top">
          {view.template ? (
            <>
              <p className="text-[0.8125rem] text-ink">{view.template.name}</p>
              <Mono className="mt-0.5 block text-[0.6875rem] text-ink-subtle">
                {String(view.template.id)}
              </Mono>
            </>
          ) : (
            <span className="text-xs text-danger-ink">template missing from this version</span>
          )}
        </TableCell>
        <TableCell className="min-w-[13rem] align-top">
          {view.requiredKeys.length === 0 ? (
            <span className="text-xs text-ink-subtle">none</span>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {view.requiredKeys.map((key) => {
                const failed = view.resolutions.find(
                  (r) => String(r.key) === String(key) && r.failure !== null
                );
                return (
                  <li key={String(key)}>
                    <Mono
                      className={cn(
                        'rounded border px-1 py-px text-[0.6875rem]',
                        failed
                          ? 'border-danger-line bg-danger-soft text-danger-ink'
                          : 'border-line bg-surface-2 text-ink-muted'
                      )}
                    >
                      {String(key)}
                    </Mono>
                  </li>
                );
              })}
            </ul>
          )}
        </TableCell>
        <TableCell nowrap className="align-top">
          {view.answerable ? (
            <Badge variant="ok" dot>
              Answerable
            </Badge>
          ) : (
            <Badge variant="warn" dot>
              Abstaining
            </Badge>
          )}
        </TableCell>
      </TableRow>

      {open ? (
        <TableRow className="bg-surface-2/40">
          <TableCell colSpan={6} className="p-0">
            <div id={regionId} className="animate-fade-in flex flex-col gap-4 px-4 py-4">
              <ComposedPreview view={view} />
              <div className="grid gap-4 xl:grid-cols-2">
                <TemplateNodes view={view} />
                <SlotBindings view={view} />
              </div>
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

/** The sentence a shopper would receive, with every part attributed to its authority. */
function ComposedPreview({ view }: { view: ArticleView }) {
  if (view.parts.length === 0) {
    return (
      <DetailPanel title="Composed preview">
        <p className="text-[0.8125rem] text-ink-muted">
          This article&apos;s template is not present in the deployed version, so nothing can be
          composed from it.
        </p>
      </DetailPanel>
    );
  }

  return (
    <DetailPanel
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="normal-case tracking-normal">Live composed preview</span>
          {view.verifiedByRenderer ? (
            <Badge variant="ok" dot>
              produced by the renderer
            </Badge>
          ) : view.hasProductSlots ? (
            <Badge variant="neutral">product slots fill at decision time</Badge>
          ) : (
            <Badge variant="warn">cannot be composed</Badge>
          )}
        </span>
      }
    >
      <p className="text-sm leading-[2.1] text-ink">
        {view.parts.map((part) => (
          <PreviewSpan key={part.index} part={part} />
        ))}
      </p>

      <ol className="mt-3 flex flex-col gap-1.5">
        {view.parts.map((part) => (
          <li key={part.index} className="flex min-w-0 items-start gap-2.5">
            <span
              aria-hidden="true"
              className={cn(
                'mt-px flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[0.625rem] font-semibold',
                PART_STYLE[part.kind].chip
              )}
            >
              {part.index + 1}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  {PART_STYLE[part.kind].label}
                </span>
                <Mono className="text-[0.6875rem]">{part.label}</Mono>
                {part.failure ? <Badge variant="danger">{part.failure}</Badge> : null}
              </span>
              <span className="text-xs leading-relaxed text-ink-subtle">{part.detail}</span>
            </span>
          </li>
        ))}
      </ol>

      <p className="mt-3 text-xs leading-relaxed text-ink-subtle">
        {view.verifiedByRenderer
          ? 'The sentence above was produced by calling the trusted renderer, not by re-implementing it here — so a bug in this screen cannot make the preview agree with a runtime that disagrees.'
          : view.hasProductSlots
            ? 'A product slot is filled from a pinned ProductSnapshot at decision time, so a static preview has no product in hand and shows the placeholder instead.'
            : 'One or more facts do not resolve, so there is no sentence to produce. The bot abstains on this topic.'}
      </p>
    </DetailPanel>
  );
}

function PreviewSpan({ part }: { part: PreviewPart }) {
  const style = PART_STYLE[part.kind];
  if (part.kind === 'unresolved') {
    return (
      <span
        title={part.detail}
        className={cn(
          'rounded-[3px] border border-dashed border-danger-line px-1 text-[0.8125rem] font-medium text-danger-ink',
          style.span
        )}
      >
        ⟨{part.label} unavailable⟩
      </span>
    );
  }
  return (
    <span title={part.detail} className={cn('rounded-[3px] px-px', style.span)}>
      {part.text}
      <sup className="ml-0.5 select-none font-mono text-[0.5625rem] font-semibold text-ink-subtle">
        {part.index + 1}
      </sup>
    </span>
  );
}

function nodeLabel(node: RenderNode): string {
  if (node.kind === 'copy') return String(node.copyId);
  if (node.kind === 'fact') return `slot ${String(node.slot)}`;
  return `slot ${String(node.slot)}.${node.field}`;
}

function TemplateNodes({ view }: { view: ArticleView }) {
  if (!view.template) return null;
  return (
    <DetailPanel
      title={
        <span className="flex items-center gap-2">
          <Layers aria-hidden="true" className="size-3.5" />
          <span className="normal-case tracking-normal">Template nodes, in order</span>
        </span>
      }
    >
      <ol className="flex flex-col gap-1.5">
        {view.template.nodes.map((node, i) => (
          <li key={`${node.kind}-${i}`} className="flex min-w-0 items-center gap-2">
            <span className="tabular w-5 shrink-0 text-right font-mono text-[0.625rem] text-ink-subtle">
              {i + 1}
            </span>
            <Badge
              variant={node.kind === 'copy' ? 'neutral' : node.kind === 'fact' ? 'accent' : 'ok'}
            >
              {node.kind}
            </Badge>
            <Mono className="min-w-0 text-[0.6875rem]">{nodeLabel(node)}</Mono>
          </li>
        ))}
      </ol>
      <p className="mt-2.5 text-xs leading-relaxed text-ink-subtle">
        Three node kinds exist and there is no fourth. A merchant can change which fact fills a
        slot; they cannot add a node that emits text they typed.
      </p>
    </DetailPanel>
  );
}

function SlotBindings({ view }: { view: ArticleView }) {
  return (
    <DetailPanel
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          <span className="normal-case tracking-normal">Slot → fact bindings</span>
        </span>
      }
    >
      {view.bindings.length === 0 ? (
        <p className="text-[0.8125rem] text-ink-muted">
          This template binds no fact slots. Everything it renders is approved copy
          {view.hasProductSlots ? ' and pinned product fields' : ''}.
        </p>
      ) : (
        <TableScroll className="max-h-72">
          <Table density="compact">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Slot</TableHeaderCell>
                <TableHeaderCell>Bound key</TableHeaderCell>
                <TableHeaderCell>Accepts</TableHeaderCell>
                <TableHeaderCell>Resolves</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {view.bindings.map((binding) => {
                const resolution = view.resolutions.find(
                  (r) => String(r.slot) === String(binding.slot)
                );
                return (
                  <TableRow key={String(binding.slot)}>
                    <TableCell nowrap>
                      <Mono className="text-[0.6875rem]">{String(binding.slot)}</Mono>
                    </TableCell>
                    <TableCell nowrap>
                      {binding.key ? (
                        <Mono className="text-[0.6875rem]">{String(binding.key)}</Mono>
                      ) : (
                        <span className="text-xs text-danger-ink">unbound</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[10rem]">
                      <span className="text-[0.6875rem] text-ink-subtle">
                        {binding.accepts.length === 0
                          ? '—'
                          : binding.accepts
                              .map(
                                (a) =>
                                  FACT_VALUE_TYPE_LABEL[
                                    a as keyof typeof FACT_VALUE_TYPE_LABEL
                                  ] ?? a
                              )
                              .join(', ')}
                      </span>
                    </TableCell>
                    <TableCell nowrap>
                      {resolution?.resolved ? (
                        <span className="flex items-center gap-1.5">
                          <Badge variant="ok" dot>
                            r{resolution.resolved.revision}
                          </Badge>
                        </span>
                      ) : (
                        <Badge variant="danger">{resolution?.failure ?? 'missing'}</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableScroll>
      )}
      {view.hasProductSlots ? (
        <p className="mt-2.5 flex items-start gap-2 text-xs leading-relaxed text-ink-subtle">
          <Package aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          This template also carries product slots, which bind to a pinned ProductSnapshot at
          decision time rather than to a policy fact.
        </p>
      ) : null}
    </DetailPanel>
  );
}
