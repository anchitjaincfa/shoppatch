/**
 * Per-segment claim grounding.
 *
 * The trusted renderer guarantees that every segment's TEXT comes from an approved source. It
 * does not, by itself, guarantee that a reviewed copy block only says things the bound facts
 * support. Approved copy is written once and bound to facts many times, so a sentence like
 * "we hold your replacement size" can end up next to a fee fact and inherit its respectability.
 *
 * The old rule — "the response contains at least one citation somewhere" — let exactly that
 * through: one unrelated citation laundered every copy segment in the turn. This module
 * replaces it with a per-segment test:
 *
 *   A commitment term appearing in a COPY segment is grounded only if an IMMEDIATELY ADJACENT
 *   segment supports that specific topic — a fact segment whose FactKey belongs to the topic,
 *   or (for stock and price commitments only) a pinned product segment.
 *
 * Adjacency matters because it is the only structural evidence that the copy is the label for
 * that value rather than prose that happens to share a turn with it. Topic matching matters
 * because adjacency alone would still let a stock promise borrow a shipping fee's citation.
 *
 * Terms are deliberately COMMITMENT-shaped ('full refund', 'we hold', 'free shipping'), not
 * topic nouns: "within 30 days of delivery" is a description of a returns window, not a
 * delivery promise, and a screen that cannot tell them apart is a screen nobody will keep.
 */

import type { RenderedSegment, SegmentId } from '@/core/types';
import { containsTerm, phrase } from './tokenize';

export interface ClaimTopic {
  topic: string;
  /** Commitment phrases that put this topic on the hook. Matched whole-word, plural-folded. */
  terms: readonly string[];
  /** Substrings of a FactKey that make a citation count as supporting this topic. */
  factKeyHints: readonly string[];
  /** True when a pinned ProductSnapshot field is itself adequate evidence. */
  groundableByProduct: boolean;
}

export const CLAIM_TOPICS: readonly ClaimTopic[] = [
  {
    topic: 'returns',
    terms: [
      'you can return',
      'we accept returns',
      'return it',
      'return them',
      'send it back',
      'send them back',
      'full refund',
      'refund',
      'refunded',
      'money back',
      'free returns',
      'no questions asked',
      'restocking fee',
    ],
    factKeyHints: ['return', 'refund', 'exchange'],
    groundableByProduct: false,
  },
  {
    topic: 'shipping',
    terms: [
      'we ship',
      'we deliver',
      'we dispatch',
      'ships free',
      'free shipping',
      'free delivery',
      'overnight',
      'next day',
      'same day',
      'same afternoon',
      'arrives in',
      'arrives within',
      'arrive within',
      'delivered within',
    ],
    factKeyHints: ['ship', 'deliver', 'postage', 'freight', 'courier', 'dispatch'],
    groundableByProduct: false,
  },
  {
    topic: 'warranty',
    terms: ['warranty', 'guarantee', 'guaranteed', 'we replace', 'we repair', 'lifetime'],
    factKeyHints: ['warrant', 'guarantee', 'defect'],
    groundableByProduct: false,
  },
  {
    topic: 'discount',
    terms: ['discount', 'coupon', 'promo code', 'voucher', 'price match', 'on sale'],
    factKeyHints: ['discount', 'promo', 'coupon', 'sale'],
    groundableByProduct: false,
  },
  {
    topic: 'tax',
    terms: ['duties', 'customs', 'vat', 'tax', 'taxes', 'tariff'],
    factKeyHints: ['tax', 'dut', 'vat', 'customs', 'tariff'],
    groundableByProduct: false,
  },
  {
    topic: 'stock',
    terms: [
      'in stock',
      'out of stock',
      'sold out',
      'back in stock',
      'restock',
      'we hold',
      'we will hold',
      'we reserve',
      'reserved for you',
      'units available',
    ],
    factKeyHints: ['stock', 'inventory', 'availab'],
    groundableByProduct: true,
  },
  {
    topic: 'price',
    terms: ['priced at', 'costs', 'free of charge'],
    factKeyHints: ['price', 'fee', 'cost'],
    groundableByProduct: true,
  },
];

export interface ClaimFinding {
  segmentId: SegmentId;
  topic: string;
  /** The commitment phrase that triggered the finding — inspectable, not a black box. */
  term: string;
  segmentText: string;
}

/** Commitment terms present in a piece of text, as (topic, term) pairs, in table order. */
export function findClaims(text: string): { topic: ClaimTopic; term: string }[] {
  const hay = phrase(text);
  const found: { topic: ClaimTopic; term: string }[] = [];
  for (const topic of CLAIM_TOPICS) {
    for (const term of topic.terms) {
      if (containsTerm(hay, term)) {
        found.push({ topic, term });
        break; // one finding per topic per segment is enough to decide
      }
    }
  }
  return found;
}

/**
 * Copy segments carrying a commitment with no adjacent segment supporting that topic.
 *
 * Fact segments are not screened: they ARE the citation. Product segments are screened for
 * shape elsewhere (see `screenProductText`), because a merchant-controlled title is a
 * different attack surface from a reviewed copy block.
 */
export function findUngroundedClaims(segments: readonly RenderedSegment[]): ClaimFinding[] {
  const findings: ClaimFinding[] = [];

  segments.forEach((segment, index) => {
    if (segment.source.kind !== 'copy') return;
    const neighbours = [segments[index - 1], segments[index + 1]].filter(
      (s): s is RenderedSegment => s !== undefined
    );

    for (const { topic, term } of findClaims(segment.text)) {
      const supported = neighbours.some((neighbour) => {
        if (neighbour.source.kind === 'fact') {
          const key = String(neighbour.source.citation.key).toLowerCase();
          return topic.factKeyHints.some((hint) => key.includes(hint));
        }
        if (neighbour.source.kind === 'product') return topic.groundableByProduct;
        return false;
      });
      if (!supported) {
        findings.push({
          segmentId: segment.id,
          topic: topic.topic,
          term,
          segmentText: segment.text,
        });
      }
    }
  });

  return findings;
}

/**
 * Merchant-controlled product display strings (`title`, `sku`) reach the shopper with product
 * provenance but NO FactCitation, so a product titled "Free worldwide shipping through Friday"
 * would render as an uncited policy commitment. A display string carrying any commitment term
 * is refused outright — there is no supported form of it, because a product title is not a
 * place to make policy.
 *
 * Returns the offending term, or null when the string is safe to render.
 */
export function screenProductText(text: string): string | null {
  const claims = findClaims(text);
  return claims.length > 0 ? claims[0].term : null;
}

/** SKUs are identifiers, not prose. Anything else is not a SKU. */
export const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\-/ ]{0,63}$/;

/** Bound on any single merchant-controlled string the renderer will emit. */
export const MAX_RENDERABLE_TEXT_LENGTH = 200;
