/**
 * THE TRUSTED RENDERER.
 *
 * This module is the whole safety argument. Read it as a proof obligation:
 *
 *   Every RenderedSegment is produced by exactly one of three functions —
 *   `copySegment` (text copied verbatim from the ApprovedCopy registry, which is code-owned
 *   and reviewed), `factSegment` (text produced by `formatFactValue` from an authorized
 *   FactSnapshot, carrying a FactCitation), or `productSegment` (text produced by
 *   `formatProductField` from a pinned ProductSnapshot, carrying productId + revision).
 *
 * There is NO function in this file that accepts a caller-supplied string and turns it into a
 * segment. Consequently "the bot made an unauthorized claim" is not an operation the execution
 * model has — rather than something a validator tries to notice after the fact.
 *
 * And the concatenation invariant, `renderedText === segments.map(s => s.text).join('')`, is
 * not an assertion made about the output: `renderText` is literally that expression, and it is
 * the only way callers are given the text.
 */

import type {
  ApprovedCopy,
  CopyId,
  FactCitation,
  FactSnapshot,
  FactValue,
  ProductSnapshot,
  RenderNode,
  RenderedSegment,
  TemplateSlot,
} from '@/core/types';
import { segmentId } from '@/core/ids';
import { RuntimeManifestError } from './errors';
import { productDefect } from './products';
import { isRenderableFactValue } from './facts';

export interface RenderContext {
  /** CopyId -> approved copy. Built once per turn from the manifest. */
  copy: ReadonlyMap<CopyId, ApprovedCopy>;
  /** Template fact slot -> the snapshot resolved for it. Populated only after facts resolve. */
  facts: ReadonlyMap<TemplateSlot, FactSnapshot>;
  /** Template product slot -> the pinned product the decision selected. */
  products: ReadonlyMap<TemplateSlot, ProductSnapshot>;
}

/**
 * Renders a node list into provenance-bearing segments.
 *
 * `startIndex` keeps segment ids unique and stable within a turn (`seg_0`, `seg_1`, ...).
 * They are positional and therefore reproducible: the same input yields the same ids.
 */
export function renderNodes(
  nodes: readonly RenderNode[],
  ctx: RenderContext,
  startIndex = 0
): RenderedSegment[] {
  const segments: RenderedSegment[] = [];
  let i = startIndex;
  for (const node of nodes) {
    segments.push(renderNode(node, ctx, i));
    i += 1;
  }
  return segments;
}

function renderNode(node: RenderNode, ctx: RenderContext, index: number): RenderedSegment {
  const id = segmentId(`seg_${index}`);
  switch (node.kind) {
    case 'copy': {
      const approved = ctx.copy.get(node.copyId);
      if (!approved) {
        throw new RuntimeManifestError(`copy node references unknown CopyId '${node.copyId}'`);
      }
      // Verbatim. No interpolation, no templating, no escaping-that-could-be-bypassed.
      return { id, source: { kind: 'copy', copyId: approved.id }, text: approved.text };
    }
    case 'fact': {
      const snapshot = ctx.facts.get(node.slot);
      if (!snapshot) {
        // Unreachable in `decide`: facts are resolved BEFORE rendering and an unresolvable
        // fact abstains. Reaching here means a caller skipped resolution.
        throw new RuntimeManifestError(
          `fact node for slot '${node.slot}' rendered without a resolved FactSnapshot`
        );
      }
      // A text-valued fact is the one merchant-authored string this renderer emits. It is
      // always citation-bearing (the source below is inseparable from the text), and it is
      // still held to a shape — see isRenderableFactValue.
      if (!isRenderableFactValue(snapshot.value)) {
        throw new RuntimeManifestError(
          `fact '${snapshot.factId}' has a value that is not safe to render`
        );
      }
      return {
        id,
        source: { kind: 'fact', citation: citationOf(snapshot) },
        text: formatFactValue(snapshot.value),
      };
    }
    case 'product': {
      const product = ctx.products.get(node.slot);
      if (!product) {
        throw new RuntimeManifestError(
          `product node for slot '${node.slot}' rendered without a bound ProductSnapshot`
        );
      }
      // Independent of whatever the decision policy screened: a product segment carries
      // provenance but NO FactCitation, so an untrustworthy snapshot or a title making a policy
      // commitment must never reach a shopper through this path either.
      const defect = productDefect(product);
      if (defect !== null) {
        throw new RuntimeManifestError(`product '${product.id}' is not renderable: ${defect}`);
      }
      return {
        id,
        source: {
          kind: 'product',
          productId: product.id,
          field: node.field,
          revision: product.revision,
        },
        text: formatProductField(product, node.field),
      };
    }
  }
}

export function citationOf(snapshot: FactSnapshot): FactCitation {
  return {
    factId: snapshot.factId,
    key: snapshot.key,
    revision: snapshot.revision,
    valueHash: snapshot.valueHash,
  };
}

/** The one and only definition of the shopper-visible text of a turn. */
export function renderText(segments: readonly RenderedSegment[]): string {
  return segments.map((s) => s.text).join('');
}

/** Citations carried by the fact-sourced segments, in render order. */
export function citationsOf(segments: readonly RenderedSegment[]): FactCitation[] {
  return segments.flatMap((s) => (s.source.kind === 'fact' ? [s.source.citation] : []));
}

// ═══════════════════════════ deterministic value formatting ═══════════════════════════

/**
 * FactValue -> shopper-visible text. Total, pure, and dependency-free (no Intl: locale data
 * differs between Node versions and browsers, which would break byte-identical reproducibility
 * of an eval run).
 */
export function formatFactValue(value: FactValue): string {
  switch (value.type) {
    case 'countries': {
      const included =
        value.included.length === 0 ? 'no listed destinations' : formatList(value.included);
      if (value.excluded.length === 0) return included;
      return `${included}, excluding ${formatList(value.excluded)}`;
    }
    case 'window':
      return formatDays(value.days);
    case 'fee': {
      const amount = formatMoney(value.amountCents, value.currency);
      if (value.freeAboveCents === undefined) return amount;
      return `${amount} (free over ${formatMoney(value.freeAboveCents, value.currency)})`;
    }
    case 'duration':
      return value.minDays === value.maxDays
        ? formatDays(value.minDays)
        : `${value.minDays} to ${value.maxDays} days`;
    case 'boolean':
      return value.value ? 'yes' : 'no';
    case 'text':
      // The single merchant-influenced string in the renderer. It is still not free prose:
      // it is a versioned, provenance-bearing, revocable FactValue written by an explicit
      // merchant command, and it always renders with a citation attached.
      return value.value;
  }
}

export function formatProductField(
  product: ProductSnapshot,
  field: 'title' | 'price' | 'stock' | 'sku'
): string {
  switch (field) {
    case 'title':
      return product.title;
    case 'price':
      return formatMoney(product.priceCents, product.currency);
    case 'stock':
      return String(product.stockQty);
    case 'sku':
      return product.sku;
  }
}

/** 'a', 'a and b', 'a, b and c' — no Oxford comma, one rule, no locale dependency. */
export function formatList(items: readonly string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function formatDays(days: number): string {
  return days === 1 ? '1 day' : `${days} days`;
}

const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = {
  USD: '$',
  CAD: 'CA$',
  AUD: 'A$',
  GBP: '£',
  EUR: '€',
};

export function formatMoney(amountCents: number, currency: string): string {
  const code = currency.toUpperCase();
  const negative = amountCents < 0;
  const abs = Math.abs(amountCents);
  const body = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  const symbol = CURRENCY_SYMBOLS[code];
  const rendered = symbol ? `${symbol}${body}` : `${body} ${code}`;
  return negative ? `-${rendered}` : rendered;
}

export function buildCopyIndex(copy: readonly ApprovedCopy[]): ReadonlyMap<CopyId, ApprovedCopy> {
  return new Map(copy.map((c) => [c.id, c]));
}
