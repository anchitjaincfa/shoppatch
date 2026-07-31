/**
 * Naming a cluster, deterministically, from evidence.
 *
 * A cluster's name is the terms that DISTINGUISH it from the rest of the corpus — the terms
 * whose mean tf-idf inside the cluster most exceeds their mean tf-idf across every gap. That
 * is deliberately not "the most frequent terms": 'ship' can be the commonest word in every
 * cluster in a footwear corpus and still say nothing about which cluster you are looking at.
 * Lift over the corpus is what makes 'canada' beat 'ship', with no model involved.
 *
 * ── suggestedFactKeys: KEYS ONLY, NEVER VALUES ───────────────────────────────
 * CRITICAL: this module proposes fact KEYS ('shipping.international.regions'), never fact
 * VALUES. The corpus is evidence of DEMAND — it establishes WHICH QUESTION needs answering and
 * nothing whatsoever about what the answer is. A shopper asking "do you ship to canada?" is not
 * evidence that we ship to Canada. Only a merchant, through an attested PolicyFact, supplies an
 * answer. There is no code path from a gap question to a FactValue, and there must never be one.
 */

import { factKey } from '@/core/ids';
import type { FactKey, GapEvent, GapId, GapReasonCode } from '@/core/types';
import { compareStrings, type GapAnalysisConfig } from './config';
import { centroid, cosine, displayTerm, type GapVectorSpace } from './vectorize';

export interface TermLift {
  term: string;
  display: string;
  /** mean tf-idf inside the cluster − mean tf-idf across the whole corpus. */
  lift: number;
}

export interface ClusterLabeling {
  label: string;
  /** Merchant-facing display forms of the top distinguishing terms. */
  topTerms: string[];
  /** Raw vocabulary tokens behind `topTerms` — what the fact-key rules read. */
  rawTerms: string[];
  exemplarQuestions: string[];
  suggestedFactKeys: FactKey[];
}

// ═══════════════════════════ distinguishing terms ═══════════════════════════

export function termLifts(
  memberGapIds: readonly GapId[],
  space: GapVectorSpace,
  config: GapAnalysisConfig
): TermLift[] {
  if (memberGapIds.length === 0) return [];
  const members = new Set<GapId>(memberGapIds);

  const clusterSums = new Map<number, number>();
  const corpusSums = new Map<number, number>();
  for (const gapId of space.gapIds) {
    const vector = space.vectors.get(gapId);
    if (!vector) continue;
    const inCluster = members.has(gapId);
    for (let i = 0; i < vector.indices.length; i++) {
      const column = vector.indices[i];
      const value = vector.values[i];
      corpusSums.set(column, (corpusSums.get(column) ?? 0) + value);
      if (inCluster) clusterSums.set(column, (clusterSums.get(column) ?? 0) + value);
    }
  }

  const corpusSize = space.gapIds.length === 0 ? 1 : space.gapIds.length;
  const lifts: TermLift[] = [...clusterSums.keys()]
    .sort((a, b) => a - b)
    .map((column) => {
      const term = space.vocabulary[column];
      const meanInCluster = (clusterSums.get(column) as number) / memberGapIds.length;
      const meanInCorpus = (corpusSums.get(column) ?? 0) / corpusSize;
      return { term, display: displayTerm(term), lift: meanInCluster - meanInCorpus };
    })
    .filter((t) => t.lift > config.minTermLift);

  return lifts.sort((a, b) =>
    b.lift !== a.lift ? (a.lift < b.lift ? 1 : -1) : compareStrings(a.term, b.term)
  );
}

// ═══════════════════════════ exemplars ═══════════════════════════

/** Members closest to the cluster centroid — the questions that best typify the group. */
export function exemplarQuestions(
  memberGapIds: readonly GapId[],
  space: GapVectorSpace,
  config: GapAnalysisConfig
): string[] {
  const vectors = memberGapIds
    .map((id) => space.vectors.get(id))
    .filter((v): v is NonNullable<typeof v> => v !== undefined);
  if (vectors.length === 0) return [];
  const center = centroid(vectors);
  const scored = memberGapIds.map((id) => {
    const vector = space.vectors.get(id);
    return { id, score: vector ? cosine(vector, center) : 0 };
  });
  scored.sort((a, b) =>
    b.score !== a.score ? (a.score < b.score ? 1 : -1) : compareStrings(a.id, b.id)
  );
  return scored
    .slice(0, config.maxExemplars)
    .map(({ id }) => space.questions.get(id) ?? '')
    .filter((q) => q.length > 0);
}

// ═══════════════════════════ fact-key suggestion ═══════════════════════════

/**
 * An explicit, inspectable lookup table. Not a heuristic score, not a model: a rule fires when
 * one of its terms is among the cluster's distinguishing terms (and, if the rule names reason
 * codes, when the cluster actually contains one of them).
 *
 * Every `keys` entry is a KEY. If you ever feel tempted to add a `value` field to this table,
 * that is the moment the product stops being safe — the merchant answers, not the corpus.
 */
export interface FactKeyRule {
  /** Why this rule exists, shown next to the suggestion in the UI. */
  because: string;
  /** Any-of. Matched against the cluster's raw distinguishing terms. */
  whenTerms: readonly string[];
  /** Optional any-of constraint on the reason codes the cluster's gaps actually recorded. */
  whenReasonCodes?: readonly GapReasonCode[];
  keys: readonly FactKey[];
}

export const FACT_KEY_RULES: readonly FactKeyRule[] = [
  {
    because: 'Shoppers are asking whether and where we ship outside the domestic market.',
    whenTerms: ['geo:international'],
    keys: [factKey('shipping.international.regions'), factKey('shipping.international.fee')],
  },
  {
    because: 'The cluster asks what shipping costs.',
    whenTerms: ['postage', 'freight'],
    keys: [factKey('shipping.domestic.fee')],
  },
  {
    because: 'The cluster asks how quickly an order arrives.',
    whenTerms: ['topic:delivery_time', 'arrive'],
    keys: [factKey('delivery.time'), factKey('delivery.guarantee')],
  },
  {
    because: 'The cluster asks about returning or exchanging an order.',
    whenTerms: ['topic:returns', 'return', 'refund', 'exchange'],
    keys: [
      factKey('returns.window'),
      factKey('returns.condition'),
      factKey('returns.exchange.fee'),
    ],
  },
  {
    because: 'The cluster asks how the product fits.',
    whenTerms: ['topic:sizing', 'size', 'fit', 'width'],
    keys: [factKey('sizing.guidance')],
  },
  {
    because: 'The cluster asks what the warranty covers.',
    whenTerms: ['topic:warranty', 'warranty', 'defect'],
    keys: [factKey('warranty.duration'), factKey('warranty.coverage')],
  },
  {
    because: 'The cluster asks for a discount, which only an authorized fact may permit.',
    whenTerms: ['topic:discount', 'discount', 'coupon', 'promo'],
    keys: [factKey('discount.authority')],
  },
  {
    because: 'An objection was raised that may only be answered from an authorized fact.',
    whenTerms: ['topic:returns', 'topic:warranty', 'topic:sizing'],
    whenReasonCodes: ['objection_requires_fact'],
    keys: [],
  },
];

/**
 * Deterministic: rules are evaluated in table order and keys are de-duplicated in that order.
 *
 * Note what is deliberately absent: 'out_of_stock_no_alternative' maps to NO fact key. Nothing
 * a merchant could write down as a policy fact fixes an empty shelf, and inventing a key here
 * so the surface looks helpful would be a fabricated recommendation.
 */
export function suggestFactKeys(
  rawTerms: readonly string[],
  reasonCodes: readonly GapReasonCode[]
): FactKey[] {
  const terms = new Set(rawTerms);
  const codes = new Set<GapReasonCode>(reasonCodes);
  const out: FactKey[] = [];
  for (const rule of FACT_KEY_RULES) {
    if (rule.whenReasonCodes && !rule.whenReasonCodes.some((c) => codes.has(c))) continue;
    if (!rule.whenTerms.some((t) => terms.has(t))) continue;
    for (const key of rule.keys) if (!out.includes(key)) out.push(key);
  }
  return out;
}

// ═══════════════════════════ the whole labelling ═══════════════════════════

export function labelCluster(
  memberGapIds: readonly GapId[],
  gapsById: ReadonlyMap<GapId, GapEvent>,
  space: GapVectorSpace,
  config: GapAnalysisConfig
): ClusterLabeling {
  const lifts = termLifts(memberGapIds, space, config).slice(0, config.maxTopTerms);
  const topTerms = lifts.map((t) => t.display);
  const rawTerms = lifts.map((t) => t.term);
  const reasonCodes = memberGapIds
    .map((id) => gapsById.get(id)?.reasonCode)
    .filter((c): c is GapReasonCode => c !== undefined);

  const labelParts = topTerms.slice(0, config.labelTermCount);
  const label = labelParts.length > 0 ? labelParts.join(' · ') : 'unlabelled gaps';

  return {
    label,
    topTerms,
    rawTerms,
    exemplarQuestions: exemplarQuestions(memberGapIds, space, config),
    suggestedFactKeys: suggestFactKeys(rawTerms, reasonCodes),
  };
}
