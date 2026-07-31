'use client';

/**
 * The catalog, as the runtime sees it.
 *
 * These rows are not a live product feed. They are the ProductSnapshots EMBEDDED in the
 * deployed brain version, which is the point: a price the bot quoted has to be the price that
 * was compiled, not whatever the store has drifted to since. Stock is revisioned and pinned
 * for the same reason, and the trace inspector records `stockQtyAtDecision` from exactly these
 * numbers.
 *
 * The out-of-stock rows carry their honest alternatives — in-stock items that preserve every
 * substitution invariant. An empty alternatives list is not a bug; it is the case where the
 * bot declines to substitute rather than offering something that is not the same shoe.
 */

import * as React from 'react';
import { Filter, PackageSearch, SearchX, ShoppingBasket } from 'lucide-react';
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
import { formatMoney } from '@/core/runtime/render';
import { SUBSTITUTE_MATCH_ATTRIBUTES } from '@/core/seed/products';
import type { KnowledgeModel, ProductView } from '../lib/derive';
import { formatAttributeName, formatAttributeValue, formatCount } from '../lib/format';
import { DesignNote, DetailPanel, Mono, RowDisclosure } from './chrome';

type StockFilter = 'all' | 'in_stock' | 'out_of_stock';

export function CatalogTab({ model }: { model: KnowledgeModel }) {
  const [query, setQuery] = React.useState('');
  const [stock, setStock] = React.useState<StockFilter>('all');
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set());

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return model.products.filter((view) => {
      if (stock === 'in_stock' && view.outOfStock) return false;
      if (stock === 'out_of_stock' && !view.outOfStock) return false;
      if (q.length === 0) return true;
      const p = view.product;
      const haystack = [
        p.sku,
        p.title,
        ...p.keywords,
        ...Object.entries(p.attributes).map(([k, v]) => `${k} ${v}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [model.products, query, stock]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const stranded = model.products.filter((p) => p.outOfStock && p.alternatives.length === 0);

  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Catalog snapshot"
        description="The products embedded in the deployed brain version, with the exact revision, price and stock the runtime decides against."
        provenance="executed"
        provenanceDetail={
          model.versionLabel
            ? `Read from the deployed version (${model.versionLabel})`
            : 'Read from the deployed version'
        }
        icon={<ShoppingBasket />}
        flush
        actions={
          <span className="hidden whitespace-nowrap text-xs text-ink-subtle sm:inline">
            {rows.length} of {model.counts.products} · {model.counts.outOfStock} out of stock
          </span>
        }
        footer={
          <span>
            Every field is covered by <Mono className="text-[0.6875rem]">contentHash</Mono>, which
            is verified before matching or rendering — so a price cannot change under a fixed
            revision and still reach a shopper.
          </span>
        }
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-end">
          <Input
            label="Filter"
            placeholder="SKU, title, keyword or attribute…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leadingIcon={<Filter aria-hidden="true" className="size-3.5" />}
            inputSize="sm"
            containerClassName="min-w-0 flex-1"
          />
          <Select
            label="Stock"
            selectSize="sm"
            value={stock}
            onChange={(e) => setStock(e.target.value as StockFilter)}
            options={[
              { value: 'all', label: 'All products' },
              { value: 'in_stock', label: 'In stock' },
              { value: 'out_of_stock', label: 'Out of stock' },
            ]}
            containerClassName="sm:w-48"
          />
        </div>

        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              size="sm"
              icon={<SearchX />}
              title="No products match"
              description="Clear the filter or switch the stock selector back to all products."
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setStock('all');
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          </div>
        ) : (
          <TableScroll className="max-h-[38rem] rounded-none border-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell className="w-10">
                    <span className="sr-only">Expand</span>
                  </TableHeaderCell>
                  <TableHeaderCell>Product</TableHeaderCell>
                  <TableHeaderCell>Attributes</TableHeaderCell>
                  <TableHeaderCell numeric>Price</TableHeaderCell>
                  <TableHeaderCell numeric>Stock</TableHeaderCell>
                  <TableHeaderCell numeric>Rev</TableHeaderCell>
                  <TableHeaderCell>Alternatives</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((view) => (
                  <ProductRows
                    key={String(view.product.id)}
                    view={view}
                    open={expanded.has(String(view.product.id))}
                    onToggle={() => toggle(String(view.product.id))}
                  />
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        )}
      </SectionCard>

      {stranded.length > 0 ? (
        <SectionCard
          title="Out of stock with no honest substitute"
          description="These are the turns that end in out_of_stock_no_alternative. Nothing in the catalog preserves every invariant, so the bot declines rather than offering a different shoe."
          provenance="executed"
          icon={<PackageSearch />}
        >
          <ul className="flex flex-col gap-2">
            {stranded.map((view) => (
              <li
                key={String(view.product.id)}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-warn-line bg-warn-soft/50 px-3 py-2"
              >
                <span className="text-[0.8125rem] font-medium text-ink">{view.product.title}</span>
                <Mono className="text-[0.6875rem]">{view.product.sku}</Mono>
                <Badge variant="warn">no substitute</Badge>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <DesignNote title="What counts as an honest alternative">
        <p>
          A substitute may differ in model or price, but it may not differ on{' '}
          {SUBSTITUTE_MATCH_ATTRIBUTES.map((attr, i) => (
            <React.Fragment key={attr}>
              {i > 0 ? ', ' : ''}
              <Mono className="text-[0.6875rem]">{attr}</Mono>
            </React.Fragment>
          ))}
          . Those are the attributes a shopper chose on, so changing one is not an alternative —
          it is a different answer to a different question.
        </p>
        <p className="mt-2">
          When no in-stock product clears that bar, the list below is empty and the runtime
          records <Mono className="text-[0.6875rem]">out_of_stock_no_alternative</Mono> rather
          than recommending the closest thing it can find.
        </p>
      </DesignNote>
    </div>
  );
}

function ProductRows({
  view,
  open,
  onToggle,
}: {
  view: ProductView;
  open: boolean;
  onToggle: () => void;
}) {
  const { product } = view;
  const regionId = `product-detail-${String(product.id).replace(/[^a-z0-9]+/gi, '-')}`;
  const attributes = Object.entries(product.attributes);

  return (
    <>
      <TableRow className={cn(view.outOfStock && 'bg-warn-soft/30')}>
        <TableCell className="w-10 align-top">
          <RowDisclosure
            open={open}
            controls={regionId}
            onToggle={onToggle}
            label={`${open ? 'Hide' : 'Show'} details for ${product.title}`}
          />
        </TableCell>

        <TableCell className="min-w-[14rem] max-w-[22rem] align-top">
          <p className="text-[0.8125rem] font-medium leading-snug text-ink">{product.title}</p>
          <Mono className="mt-1 block text-[0.6875rem] text-ink-subtle">{product.sku}</Mono>
        </TableCell>

        <TableCell className="min-w-[14rem] max-w-[22rem] align-top">
          <ul className="flex flex-wrap gap-1.5">
            {attributes.map(([key, value]) => (
              <li
                key={key}
                className="rounded border border-line bg-surface-2 px-1.5 py-px text-[0.6875rem] text-ink-muted"
              >
                <span className="text-ink-subtle">{formatAttributeName(key)}</span>{' '}
                <span className="font-medium text-ink">{formatAttributeValue(value)}</span>
              </li>
            ))}
          </ul>
        </TableCell>

        <TableCell numeric className="align-top">
          {formatMoney(product.priceCents, product.currency)}
        </TableCell>

        <TableCell numeric className="align-top">
          <span
            className={cn(
              'tabular font-medium',
              view.outOfStock ? 'text-danger-ink' : view.lowStock ? 'text-warn-ink' : 'text-ink'
            )}
          >
            {formatCount(product.stockQty)}
          </span>
          <div className="mt-1">
            {view.outOfStock ? (
              <Badge variant="danger" dot>
                out of stock
              </Badge>
            ) : view.lowStock ? (
              <Badge variant="warn">low</Badge>
            ) : null}
          </div>
        </TableCell>

        <TableCell numeric className="align-top">
          {product.revision}
        </TableCell>

        <TableCell className="min-w-[12rem] align-top">
          {!view.outOfStock ? (
            <span className="text-xs text-ink-subtle">—</span>
          ) : view.alternatives.length === 0 ? (
            <Badge variant="warn">none — bot declines</Badge>
          ) : (
            <ul className="flex flex-col gap-1">
              {view.alternatives.map((alt) => (
                <li key={String(alt.id)} className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[0.8125rem] text-ink">{alt.title}</span>
                  <Badge variant="ok">{formatCount(alt.stockQty)} in stock</Badge>
                </li>
              ))}
            </ul>
          )}
        </TableCell>
      </TableRow>

      {open ? (
        <TableRow className="bg-surface-2/40">
          <TableCell colSpan={7} className="p-0">
            <div id={regionId} className="animate-fade-in grid gap-4 px-4 py-4 xl:grid-cols-2">
              <DetailPanel title="Pinned snapshot">
                <dl className="flex flex-col gap-2 text-[0.8125rem]">
                  <Pair label="Product id" value={<Mono>{String(product.id)}</Mono>} />
                  <Pair label="SKU" value={<Mono>{product.sku}</Mono>} />
                  <Pair label="Revision" value={<span className="tabular">{product.revision}</span>} />
                  <Pair
                    label="Content hash"
                    value={<Mono>{String(product.contentHash)}</Mono>}
                  />
                  <Pair
                    label="Retrieval keywords"
                    value={
                      <span className="flex flex-wrap gap-1.5">
                        {product.keywords.map((k) => (
                          <Mono key={k} className="text-[0.6875rem]">
                            {k}
                          </Mono>
                        ))}
                      </span>
                    }
                  />
                </dl>
              </DetailPanel>

              <DetailPanel title="Substitution check">
                {!view.outOfStock ? (
                  <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
                    In stock, so no substitution is needed. If it sells out, the same invariants
                    below decide what may be offered instead.
                  </p>
                ) : view.alternatives.length === 0 ? (
                  <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
                    No in-stock product matches on every invariant attribute, so the runtime
                    records <Mono className="text-[0.6875rem]">out_of_stock_no_alternative</Mono>{' '}
                    and the bot says so rather than offering a near-miss.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {view.alternatives.map((alt) => (
                      <li key={String(alt.id)} className="flex flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[0.8125rem] font-medium text-ink">{alt.title}</span>
                          <Mono className="text-[0.6875rem]">{alt.sku}</Mono>
                          <span className="tabular text-xs text-ink-muted">
                            {formatMoney(alt.priceCents, alt.currency)}
                          </span>
                        </span>
                        <span className="text-[0.6875rem] text-ink-subtle">
                          matches on{' '}
                          {SUBSTITUTE_MATCH_ATTRIBUTES.filter(
                            (a) => alt.attributes[a] === product.attributes[a]
                          ).join(', ')}
                          {' · '}
                          {formatCount(alt.stockQty)} in stock at this revision
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </DetailPanel>
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function Pair({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
      <dt className="shrink-0 text-xs text-ink-subtle sm:w-32">{label}</dt>
      <dd className="min-w-0 break-all text-ink">{value}</dd>
    </div>
  );
}
