/**
 * Deterministic TF-IDF over gap questions.
 *
 * Determinism rules obeyed here, all of them load-bearing for "same corpus ⇒ same clusters":
 *   • the tokenizer is the runtime's ONE tokenizer (@/core/runtime/tokenize) — never a second one
 *   • documents are processed in gapId order, never in argument order
 *   • the vocabulary is built in sorted term order, so a term's column index is a function of
 *     the corpus, not of who was inserted first
 *   • vectors are sparse arrays kept in ascending column order, so a dot product sums its terms
 *     in one fixed order and floating-point addition cannot reassociate between runs
 *   • ordering uses an explicit `a < b ? -1 : …` comparator — `localeCompare` is locale- and
 *     ICU-version-dependent and is banned in this module
 *   • no Math.random, no Date.now
 *
 * ── The concept lexicon ──────────────────────────────────────────────────────
 * Raw words alone cannot see that "do you ship to canada?" and "I live in Ireland, is that a
 * problem?" are the same unanswered question: they share no token. So this module also matches
 * a small, CODE-OWNED, CLOSED lexicon of surface forms and maps them to concept tokens
 * ('canada' → 'geo:international'). This is the same device the runtime already uses for slot
 * cues and guardrail terms: a declared vocabulary, fully inspectable in this file, with no
 * model and no inference. It recognizes vocabulary; it never proposes an answer.
 */

import { containsTerm, foldToken, phrase, tokenize } from '@/core/runtime/tokenize';
import type { GapEvent, GapId } from '@/core/types';
import { compareStrings, type GapAnalysisConfig } from './config';

// ═══════════════════════════ surface normalization ═══════════════════════════

/**
 * Morphological folding only — variants of the SAME word, not words with related meanings.
 * ('shipping' → 'ship' is spelling; 'postage' → 'ship' would be a judgement, so it is absent.)
 * The tokenizer's `foldToken` already removes a trailing 's' from words of four letters or more,
 * so plurals are not listed here.
 */
export const SURFACE_SYNONYMS: ReadonlyMap<string, string> = new Map([
  ['shipping', 'ship'],
  ['shipment', 'ship'],
  ['shipped', 'ship'],
  ['delivery', 'deliver'],
  ['deliverie', 'deliver'],
  ['delivered', 'deliver'],
  ['delivering', 'deliver'],
  ['sending', 'send'],
  ['sent', 'send'],
  ['ordered', 'order'],
  ['ordering', 'order'],
  ['returned', 'return'],
  ['returning', 'return'],
  ['sizing', 'size'],
  ['sized', 'size'],
  ['fits', 'fit'],
  ['fitting', 'fit'],
  ['pricing', 'price'],
  ['costing', 'cost'],
  ['arrives', 'arrive'],
  ['arrival', 'arrive'],
  ['arriving', 'arrive'],
]);

// ═══════════════════════════ the concept lexicon ═══════════════════════════

export interface ConceptDefinition {
  /** Rendered into a human label instead of the raw token. */
  display: string;
  /**
   * Surface forms. A multi-word entry is matched as a whole PHRASE by the runtime's
   * `containsTerm`, so 'outside the us' matches only that phrase and 'us' alone does not.
   */
  markers: readonly string[];
}

/**
 * CLOSED and code-owned. Every entry is demand vocabulary — words shoppers use to ASK. No
 * entry encodes a policy, a country we ship to, a fee, or any other answer.
 */
export const CONCEPTS: ReadonlyMap<string, ConceptDefinition> = new Map([
  [
    'geo:international',
    {
      display: 'international shipping',
      markers: [
        'international',
        'internationally',
        'worldwide',
        'overseas',
        'abroad',
        'apo',
        'fpo',
        'customs',
        'duty',
        'duties',
        'outside the us',
        'outside the usa',
        'outside the states',
        'us only',
        'usa only',
        'only in the us',
        'only in the states',
        'other countries',
        'another country',
        'different country',
        // countries
        'canada',
        'mexico',
        'uk',
        'united kingdom',
        'britain',
        'england',
        'scotland',
        'wales',
        'ireland',
        'france',
        'germany',
        'spain',
        'italy',
        'portugal',
        'netherlands',
        'holland',
        'belgium',
        'switzerland',
        'austria',
        'poland',
        'sweden',
        'norway',
        'denmark',
        'finland',
        'greece',
        'australia',
        'new zealand',
        'japan',
        'china',
        'korea',
        'singapore',
        'india',
        'brazil',
        'argentina',
        'chile',
        'colombia',
        'south africa',
        'israel',
        'uae',
        'europe',
        'european',
        // cities that are unambiguously outside the merchant's domestic market
        'toronto',
        'vancouver',
        'montreal',
        'ottawa',
        'calgary',
        'london',
        'bristol',
        'manchester',
        'glasgow',
        'dublin',
        'berlin',
        'munich',
        'hamburg',
        'paris',
        'amsterdam',
        'rotterdam',
        'madrid',
        'barcelona',
        'rome',
        'milan',
        'sydney',
        'melbourne',
        'brisbane',
        'auckland',
        'wellington',
        'tokyo',
      ],
    },
  ],
  [
    'topic:sizing',
    {
      display: 'sizing',
      markers: [
        'size',
        'sizing',
        'fit',
        'fits',
        'true to size',
        'run big',
        'runs big',
        'run small',
        'runs small',
        'half size',
        'size up',
        'size down',
        'width',
        'narrow',
        'wide feet',
        'wide foot',
      ],
    },
  ],
  [
    'topic:returns',
    {
      display: 'returns',
      markers: [
        'return',
        'returns',
        'refund',
        'refunded',
        'exchange',
        'send back',
        'send them back',
        'money back',
        'store credit',
      ],
    },
  ],
  [
    'topic:stock',
    {
      display: 'availability',
      markers: [
        'out of stock',
        'sold out',
        'in stock',
        'back in stock',
        'restock',
        'restocked',
        'backorder',
        'back order',
        'discontinued',
      ],
    },
  ],
  [
    'topic:warranty',
    {
      display: 'warranty',
      markers: ['warranty', 'guarantee', 'guaranteed', 'defect', 'defective', 'fell apart'],
    },
  ],
  [
    'topic:discount',
    {
      display: 'discounts',
      markers: [
        'discount',
        'coupon',
        'promo code',
        'promo',
        'price match',
        'student discount',
        'voucher',
      ],
    },
  ],
  [
    'topic:delivery_time',
    {
      display: 'delivery time',
      markers: [
        'how long',
        'how soon',
        'eta',
        'overnight',
        'next day',
        'expedited',
        'rush',
        'in time for',
        'by christmas',
        'before christmas',
      ],
    },
  ],
]);

/** Flattened once, in a fixed order, so marker matching is order-stable. */
const MARKER_INDEX: readonly { marker: string; concept: string }[] = [...CONCEPTS.entries()]
  .sort(([a], [b]) => compareStrings(a, b))
  .flatMap(([concept, def]) =>
    [...def.markers].sort(compareStrings).map((marker) => ({ marker, concept }))
  );

/** Human rendering for a term: concept tokens get their display name, raw words stay literal. */
export function displayTerm(term: string): string {
  return CONCEPTS.get(term)?.display ?? term;
}

// ═══════════════════════════ document expansion ═══════════════════════════

export interface WeightedTerm {
  term: string;
  /** Term-frequency contribution: 1 per raw-word occurrence, `conceptWeight` per concept hit. */
  weight: number;
}

/**
 * Expand a question into weighted terms: normalized raw words plus any concept tokens whose
 * markers the question contains. Returned sorted by term for inspectability.
 */
export function expandQuestion(question: string, config: GapAnalysisConfig): WeightedTerm[] {
  const counts = new Map<string, number>();
  for (const token of tokenize(question)) {
    const folded = foldToken(token);
    const term = SURFACE_SYNONYMS.get(folded) ?? folded;
    counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  const hay = phrase(question);
  for (const { marker, concept } of MARKER_INDEX) {
    if (containsTerm(hay, marker)) {
      counts.set(concept, (counts.get(concept) ?? 0) + config.conceptWeight);
    }
  }
  return [...counts.entries()]
    .sort(([a], [b]) => compareStrings(a, b))
    .map(([term, weight]) => ({ term, weight }));
}

// ═══════════════════════════ the vector space ═══════════════════════════

/** Sparse, ascending column indices. L2-normalized once at construction. */
export interface SparseVector {
  indices: number[];
  values: number[];
}

export interface GapVectorSpace {
  /** Sorted, deduplicated. A term's index is `vocabulary.indexOf(term)`. */
  vocabulary: string[];
  /** Aligned to `vocabulary`. Smoothed so a term present in EVERY document still has weight. */
  idf: number[];
  /** Gap ids in ascending order — the canonical document order. */
  gapIds: GapId[];
  vectors: Map<GapId, SparseVector>;
  questions: Map<GapId, string>;
}

function l2Normalize(values: number[]): void {
  let sumSq = 0;
  for (const v of values) sumSq += v * v;
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return;
  for (let i = 0; i < values.length; i++) values[i] = values[i] / norm;
}

/**
 * Build the TF-IDF space over a gap corpus.
 *
 * idf is the smoothed form `ln((N+1)/(df+1)) + 1`. Unsmoothed `ln(N/df)` collapses to exactly
 * zero for a term present in every document, which would silently delete the very concept token
 * that makes a homogeneous cluster homogeneous.
 */
export function buildVectorSpace(
  gaps: readonly GapEvent[],
  config: GapAnalysisConfig
): GapVectorSpace {
  const ordered = [...gaps].sort((a, b) => compareStrings(a.id, b.id));

  const expanded = new Map<GapId, WeightedTerm[]>();
  const documentFrequency = new Map<string, number>();
  for (const gap of ordered) {
    const terms = expandQuestion(gap.question, config);
    expanded.set(gap.id, terms);
    for (const { term } of terms) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }

  const vocabulary = [...documentFrequency.keys()].sort(compareStrings);
  const columnOf = new Map<string, number>();
  vocabulary.forEach((term, index) => columnOf.set(term, index));

  const n = ordered.length;
  const idf = vocabulary.map(
    (term) => Math.log((n + 1) / ((documentFrequency.get(term) ?? 0) + 1)) + 1
  );

  const vectors = new Map<GapId, SparseVector>();
  const questions = new Map<GapId, string>();
  for (const gap of ordered) {
    const terms = expanded.get(gap.id) ?? [];
    const entries = terms
      .map(({ term, weight }) => ({ index: columnOf.get(term) as number, weight }))
      .sort((a, b) => a.index - b.index);
    const indices = entries.map((e) => e.index);
    const values = entries.map((e) => e.weight * idf[e.index]);
    l2Normalize(values);
    vectors.set(gap.id, { indices, values });
    questions.set(gap.id, gap.question);
  }

  return { vocabulary, idf, gapIds: ordered.map((g) => g.id), vectors, questions };
}

/** Cosine similarity of two already-normalized sparse vectors: a merge-scan dot product. */
export function cosine(a: SparseVector, b: SparseVector): number {
  let i = 0;
  let j = 0;
  let dot = 0;
  while (i < a.indices.length && j < b.indices.length) {
    const ai = a.indices[i];
    const bj = b.indices[j];
    if (ai === bj) {
      dot += a.values[i] * b.values[j];
      i++;
      j++;
    } else if (ai < bj) {
      i++;
    } else {
      j++;
    }
  }
  return dot;
}

/** Mean of the given vectors, L2-normalized. Summed in ascending column order. */
export function centroid(vectors: readonly SparseVector[]): SparseVector {
  const sums = new Map<number, number>();
  for (const vector of vectors) {
    for (let i = 0; i < vector.indices.length; i++) {
      const index = vector.indices[i];
      sums.set(index, (sums.get(index) ?? 0) + vector.values[i]);
    }
  }
  const indices = [...sums.keys()].sort((a, b) => a - b);
  const count = vectors.length === 0 ? 1 : vectors.length;
  const values = indices.map((index) => (sums.get(index) as number) / count);
  l2Normalize(values);
  return { indices, values };
}

/** The tf-idf weight a document gives a term, 0 when absent. Used by labelling. */
export function weightOf(space: GapVectorSpace, gapId: GapId, column: number): number {
  const vector = space.vectors.get(gapId);
  if (!vector) return 0;
  const at = vector.indices.indexOf(column);
  return at === -1 ? 0 : vector.values[at];
}
