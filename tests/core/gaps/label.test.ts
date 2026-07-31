/**
 * Labels come from DISTINGUISHING terms, and suggestions are KEYS — never values.
 *
 * The second half of this file is the safety test: whatever the corpus says, the engine may only
 * ever produce the NAME of a fact a merchant should answer. If it could produce the answer, the
 * whole provenance model would be decorative.
 */

import { describe, expect, it } from 'vitest';
import { DEFAULT_GAP_ANALYSIS_CONFIG } from '@/core/gaps/config';
import { clusterGaps } from '@/core/gaps/cluster';
import { FACT_KEY_RULES, labelCluster, suggestFactKeys, termLifts } from '@/core/gaps/label';
import { buildVectorSpace } from '@/core/gaps/vectorize';
import type { GapCluster, GapEvent, GapId } from '@/core/types';
import { CORPUS, INTERNATIONAL_GAPS, SIZING_GAP, makeGap, shuffle } from './fixtures';

const CONFIG = DEFAULT_GAP_ANALYSIS_CONFIG;

function clusterContaining(clusters: readonly GapCluster[], gapId: GapId): GapCluster {
  const found = clusters.find((c) => c.memberGapIds.includes(gapId));
  if (!found) throw new Error(`no cluster contains ${gapId}`);
  return found;
}

describe('cluster labels', () => {
  it('names the international cluster from its distinguishing terms', () => {
    const cluster = clusterContaining(clusterGaps(CORPUS, CONFIG), INTERNATIONAL_GAPS[0].id);
    expect(cluster.label).toBe('international shipping · deliver · us');
    expect(cluster.topTerms[0]).toBe('international shipping');
    expect(cluster.label.split(' · ')).toEqual(cluster.topTerms.slice(0, CONFIG.labelTermCount));
  });

  it('names the sizing cluster from sizing terms', () => {
    const cluster = clusterContaining(clusterGaps(CORPUS, CONFIG), SIZING_GAP.id);
    expect(cluster.topTerms).toContain('sizing');
    expect(cluster.label).not.toContain('international');
  });

  it('is stable across input permutations', () => {
    const baseline = clusterGaps(CORPUS, CONFIG).map((c) => [c.label, c.topTerms]);
    for (const seed of [3, 11, 404, 20260730]) {
      expect(clusterGaps(shuffle(CORPUS, seed), CONFIG).map((c) => [c.label, c.topTerms])).toEqual(
        baseline
      );
    }
  });

  /**
   * The point of lift over the corpus. 'northwind' is in EVERY question here — often twice, so
   * it is also the most FREQUENT term in several clusters — and it distinguishes nothing.
   */
  it('never labels a cluster with a term that appears in every cluster', () => {
    const ubiquitous: GapEvent[] = [
      makeGap({ id: 'gap_u_01', question: 'does northwind northwind ship to canada' }),
      makeGap({ id: 'gap_u_02', question: 'does northwind ship to ireland northwind' }),
      makeGap({ id: 'gap_u_03', question: 'northwind northwind sizing, do these run big' }),
      makeGap({ id: 'gap_u_04', question: 'northwind sizing northwind, true to size or not' }),
      makeGap({ id: 'gap_u_05', question: 'northwind warranty northwind, sole came apart' }),
    ];
    const clusters = clusterGaps(ubiquitous, CONFIG);
    expect(clusters.length).toBeGreaterThan(1);
    for (const cluster of clusters) {
      expect(cluster.label).not.toContain('northwind');
      expect(cluster.topTerms[0]).not.toBe('northwind');
    }
    // …and it is genuinely the most frequent term, so this is not a vacuous assertion.
    const space = buildVectorSpace(ubiquitous, CONFIG);
    expect(space.vocabulary).toContain('northwind');
    const lifts = termLifts(clusters[0].memberGapIds, space, CONFIG);
    const northwind = lifts.find((t) => t.term === 'northwind');
    const leader = lifts[0];
    expect(leader.term).not.toBe('northwind');
    if (northwind) expect(northwind.lift).toBeLessThan(leader.lift);
  });
});

describe('exemplar questions', () => {
  it('picks at most maxExemplars members, and only real member questions', () => {
    const clusters = clusterGaps(CORPUS, CONFIG);
    const byId = new Map(CORPUS.map((g) => [g.id, g] as const));
    for (const cluster of clusters) {
      expect(cluster.exemplarQuestions.length).toBeLessThanOrEqual(CONFIG.maxExemplars);
      expect(cluster.exemplarQuestions.length).toBeLessThanOrEqual(cluster.memberGapIds.length);
      const memberQuestions = cluster.memberGapIds.map((id) => byId.get(id)!.question);
      for (const question of cluster.exemplarQuestions) {
        expect(memberQuestions).toContain(question);
      }
    }
  });

  it('quotes shoppers verbatim — an exemplar is evidence, not a paraphrase', () => {
    const cluster = clusterContaining(clusterGaps(CORPUS, CONFIG), INTERNATIONAL_GAPS[0].id);
    for (const question of cluster.exemplarQuestions) {
      expect(INTERNATIONAL_GAPS.map((g) => g.question)).toContain(question);
    }
  });
});

describe('suggestedFactKeys are KEYS, never VALUES', () => {
  const clusters = clusterGaps(CORPUS, CONFIG);

  it('suggests the two missing international shipping keys', () => {
    const cluster = clusterContaining(clusters, INTERNATIONAL_GAPS[0].id);
    expect(cluster.suggestedFactKeys).toEqual([
      'shipping.international.regions',
      'shipping.international.fee',
    ]);
  });

  it('every suggestion is a dotted key drawn from the inspectable rule table', () => {
    const allowed = new Set(FACT_KEY_RULES.flatMap((r) => [...r.keys]));
    for (const cluster of clusters) {
      for (const key of cluster.suggestedFactKeys) {
        expect(typeof key).toBe('string');
        expect(key).toMatch(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/);
        expect(allowed.has(key)).toBe(true);
      }
      expect(new Set(cluster.suggestedFactKeys).size).toBe(cluster.suggestedFactKeys.length);
    }
  });

  /**
   * Structural proof that no ANSWER can escape: a suggestion is a bare string, so it has no
   * `value`, no amount, no country list, no boolean — there is nowhere for an answer to sit.
   */
  it('carries no value-shaped payload of any kind', () => {
    for (const cluster of clusters) {
      for (const key of cluster.suggestedFactKeys) {
        // A bare string. Not an object, so there is no field a value could occupy.
        expect(typeof key).toBe('string');
        // No amount, no currency, no country list, no boolean: a key names a question.
        expect(key).not.toMatch(/[\d$€£]/);
        expect(key).not.toMatch(/cents|amount|included|excluded|\btrue\b|\bfalse\b/i);
      }
    }
  });

  it('the rule table itself cannot express a value', () => {
    const allowedFields = new Set(['because', 'whenTerms', 'whenReasonCodes', 'keys']);
    for (const rule of FACT_KEY_RULES) {
      for (const field of Object.keys(rule)) expect(allowedFields.has(field)).toBe(true);
      expect(Array.isArray(rule.keys)).toBe(true);
      for (const key of rule.keys) expect(typeof key).toBe('string');
    }
  });

  it('does not answer a question it merely recognized', () => {
    // Fourteen shoppers asked about Canada, the UK, Australia… That is evidence that the
    // question is unanswered. It is not evidence that we ship there, and nothing in the output
    // says whether we do.
    const cluster = clusterContaining(clusters, INTERNATIONAL_GAPS[0].id);
    const serialized = JSON.stringify(cluster);
    expect(serialized).not.toMatch(/we ship|we do ship|yes we|supported countries|shipping fee is/i);
    expect(cluster.suggestedFactKeys.join(' ')).not.toMatch(/canada|uk|australia/i);
  });

  it('suggests nothing for an out-of-stock cluster: no fact restocks a shelf', () => {
    const stock = clusterContaining(clusters, 'gap_stock_01' as GapId);
    expect(stock.suggestedFactKeys).toEqual([]);
  });

  it('reason-code-gated rules only fire for clusters that recorded that code', () => {
    expect(suggestFactKeys(['topic:returns'], ['objection_requires_fact'])).toEqual([
      'returns.window',
      'returns.condition',
      'returns.exchange.fee',
    ]);
    expect(suggestFactKeys(['geo:international'], ['below_threshold'])).toEqual([
      'shipping.international.regions',
      'shipping.international.fee',
    ]);
    expect(suggestFactKeys([], ['below_threshold'])).toEqual([]);
  });
});

describe('labelCluster on an empty membership', () => {
  it('degrades to a stated placeholder rather than a fabricated name', () => {
    const space = buildVectorSpace(CORPUS, CONFIG);
    const labelling = labelCluster([], new Map(), space, CONFIG);
    expect(labelling.label).toBe('unlabelled gaps');
    expect(labelling.topTerms).toEqual([]);
    expect(labelling.suggestedFactKeys).toEqual([]);
  });
});
