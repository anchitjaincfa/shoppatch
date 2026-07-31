/**
 * Clustering: the fourteen phrasings, the determinism property, and the input-order property.
 *
 * Input-order independence is the property most likely to be subtly broken — agglomerative
 * clustering only has a defined answer if "the best pair" is a TOTAL order — so it is tested
 * against several deterministic permutations, on membership AND on labels AND on exemplars.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { DEFAULT_GAP_ANALYSIS_CONFIG } from '@/core/gaps/config';
import { clusterGaps, groupGaps, isSingletonCluster } from '@/core/gaps/cluster';
import { buildVectorSpace, cosine } from '@/core/gaps/vectorize';
import type { GapCluster, GapId } from '@/core/types';
import { CORPUS, INTERNATIONAL_GAPS, INTERNATIONAL_GAP_IDS, SIZING_GAP, shuffle } from './fixtures';

const CONFIG = DEFAULT_GAP_ANALYSIS_CONFIG;
const SHUFFLE_SEEDS = [1, 2, 3, 17, 512, 99991];

/** Everything that must be stable, in one comparable shape. */
function signature(clusters: readonly GapCluster[]) {
  return clusters.map((c) => ({
    label: c.label,
    topTerms: c.topTerms,
    memberGapIds: c.memberGapIds,
    exemplarQuestions: c.exemplarQuestions,
    suggestedFactKeys: c.suggestedFactKeys,
  }));
}

function clusterContaining(clusters: readonly GapCluster[], gapId: GapId): GapCluster {
  const found = clusters.find((c) => c.memberGapIds.includes(gapId));
  if (!found) throw new Error(`no cluster contains ${gapId}`);
  return found;
}

describe('clusterGaps determinism', () => {
  it('produces identical output for the same input twice', () => {
    const first = clusterGaps(CORPUS, CONFIG);
    const second = clusterGaps(CORPUS, CONFIG);
    expect(canonicalHash(second)).toBe(canonicalHash(first));
  });

  it.each(SHUFFLE_SEEDS)('is independent of input order (seed %i)', (seed) => {
    const baseline = signature(clusterGaps(CORPUS, CONFIG));
    const permuted = shuffle(CORPUS, seed);
    expect(permuted.map((g) => g.id)).not.toEqual(CORPUS.map((g) => g.id));
    expect(signature(clusterGaps(permuted, CONFIG))).toEqual(baseline);
  });

  it('assigns content-addressed ids under the default binding, so ids survive permutation too', () => {
    const baseline = clusterGaps(CORPUS, CONFIG).map((c) => c.id);
    for (const seed of SHUFFLE_SEEDS) {
      expect(clusterGaps(shuffle(CORPUS, seed), CONFIG).map((c) => c.id)).toEqual(baseline);
    }
  });

  it('orders members and clusters canonically', () => {
    const clusters = clusterGaps(CORPUS, CONFIG);
    for (const cluster of clusters) {
      expect([...cluster.memberGapIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(
        cluster.memberGapIds
      );
    }
    const sizes = clusters.map((c) => c.memberGapIds.length);
    expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
  });

  it('partitions the corpus: every gap is in exactly one cluster', () => {
    const clusters = clusterGaps(CORPUS, CONFIG);
    const members = clusters.flatMap((c) => c.memberGapIds);
    expect(new Set(members).size).toBe(members.length);
    expect(new Set(members)).toEqual(new Set(CORPUS.map((g) => g.id)));
  });
});

describe('the international-shipping pattern', () => {
  it('lands all fourteen phrasings in ONE cluster', () => {
    const clusters = clusterGaps(CORPUS, CONFIG);
    const cluster = clusterContaining(clusters, INTERNATIONAL_GAPS[0].id);
    expect(cluster.memberGapIds).toEqual([...INTERNATIONAL_GAP_IDS].sort());
    expect(cluster.memberGapIds).toHaveLength(14);
  });

  it('does not admit the sizing question', () => {
    const clusters = clusterGaps(CORPUS, CONFIG);
    const international = clusterContaining(clusters, INTERNATIONAL_GAPS[0].id);
    expect(international.memberGapIds).not.toContain(SIZING_GAP.id);
    expect(clusterContaining(clusters, SIZING_GAP.id).id).not.toBe(international.id);
  });

  it('keeps domestic shipping questions out, even though they share shipping vocabulary', () => {
    const clusters = clusterGaps(CORPUS, CONFIG);
    const international = clusterContaining(clusters, INTERNATIONAL_GAPS[0].id);
    expect(international.memberGapIds).not.toContain('gap_domestic_01' as GapId);
    expect(international.memberGapIds).not.toContain('gap_domestic_02' as GapId);
  });

  it('holds together across a wide band of thresholds (it is not a knife-edge fit)', () => {
    for (const similarityThreshold of [0.2, 0.25, 0.3, 0.35, 0.4, 0.45]) {
      const clusters = clusterGaps(CORPUS, { ...CONFIG, similarityThreshold });
      const cluster = clusterContaining(clusters, INTERNATIONAL_GAPS[0].id);
      expect({ similarityThreshold, members: cluster.memberGapIds.length }).toEqual({
        similarityThreshold,
        members: 14,
      });
      expect(cluster.memberGapIds).not.toContain(SIZING_GAP.id);
    }
  });

  it('honours complete linkage: EVERY member pair clears the threshold', () => {
    const space = buildVectorSpace(CORPUS, CONFIG);
    const clusters = clusterGaps(CORPUS, CONFIG);
    for (const cluster of clusters) {
      for (const a of cluster.memberGapIds) {
        for (const b of cluster.memberGapIds) {
          if (a >= b) continue;
          expect(cosine(space.vectors.get(a)!, space.vectors.get(b)!)).toBeGreaterThanOrEqual(
            CONFIG.similarityThreshold
          );
        }
      }
    }
  });
});

describe('singletons', () => {
  it('are kept, and flagged', () => {
    const groups = groupGaps(CORPUS, CONFIG);
    const singletons = groups.filter((g) => g.singleton);
    expect(singletons.length).toBeGreaterThan(0);
    for (const group of groups) {
      expect(group.singleton).toBe(group.memberGapIds.length === 1);
    }
    const clusters = clusterGaps(CORPUS, CONFIG);
    for (const cluster of clusters) {
      expect(isSingletonCluster(cluster)).toBe(cluster.memberGapIds.length === 1);
    }
  });

  it('an unrelated one-off is a cluster of one rather than being absorbed or dropped', () => {
    const clusters = clusterGaps(CORPUS, CONFIG);
    const warranty = clusterContaining(clusters, 'gap_warranty_01' as GapId);
    expect(warranty.memberGapIds).toEqual(['gap_warranty_01']);
  });
});

describe('edge cases', () => {
  it('returns nothing for an empty corpus', () => {
    expect(clusterGaps([], CONFIG)).toEqual([]);
    expect(groupGaps([], CONFIG)).toEqual([]);
  });

  it('clusters a single gap into one singleton', () => {
    const clusters = clusterGaps([INTERNATIONAL_GAPS[0]], CONFIG);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].memberGapIds).toEqual([INTERNATIONAL_GAPS[0].id]);
  });

  it('groups identical questions together regardless of which arrived first', () => {
    const twin = { ...INTERNATIONAL_GAPS[0], id: 'gap_intl_99' as GapId };
    const forward = clusterGaps([INTERNATIONAL_GAPS[0], twin], CONFIG);
    const reverse = clusterGaps([twin, INTERNATIONAL_GAPS[0]], CONFIG);
    expect(forward[0].memberGapIds).toEqual(['gap_intl_01', 'gap_intl_99']);
    expect(signature(reverse)).toEqual(signature(forward));
  });
});
