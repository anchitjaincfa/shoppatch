/**
 * Agglomerative clustering of gap questions — cosine similarity, COMPLETE linkage, fixed
 * threshold, and a total, stable merge order.
 *
 * Complete linkage (the similarity of two clusters is the MINIMUM similarity over all member
 * pairs) is the conservative choice on purpose. Average or single linkage lets a chain of
 * loosely-related questions drift into one blob — and a merchant staring at a cluster labelled
 * "international shipping" that quietly contains three sizing questions has been lied to.
 *
 * ── Why the merge order is spelled out so carefully ──────────────────────────
 * Agglomerative clustering is only deterministic if "the best pair" is a TOTAL order. Two pairs
 * can tie on similarity to the last bit, and the winner then depends on iteration order, which
 * depends on insertion order, which depends on the order the caller happened to pass gaps in.
 * So:
 *   • groups are held in ascending order of their lowest member gapId, always;
 *   • the search scans pairs (a, b), a < b, in that order and takes a strictly greater
 *     similarity only — so a tie is won by the pair with the lowest gapId, and then by the
 *     lowest gapId of the other cluster;
 *   • merged linkage is recomputed as `min(L[a][c], L[b][c])`, which is exact — no floating
 *     point re-summation, so a merge cannot perturb a later comparison.
 * The result is byte-identical for any permutation of the input.
 */

import { canonicalHash } from '@/core/hash';
import { analysisRunId as makeAnalysisRunId, clusterId as makeClusterId } from '@/core/ids';
import type {
  AnalysisRunId,
  ClusterId,
  GapCluster,
  GapEvent,
  GapId,
  WorkspaceId,
} from '@/core/types';
import { compareStrings, type GapAnalysisConfig } from './config';
import { labelCluster } from './label';
import { buildVectorSpace, cosine, type GapVectorSpace } from './vectorize';

export interface GapGroup {
  /** Ascending gapId order. */
  memberGapIds: GapId[];
  /**
   * A group of one. Allowed — a real one-off failure is not noise and must not be silently
   * dropped — but flagged, because a singleton is evidence of ONE shopper, and the UI must not
   * present it with the same weight as a fourteen-shopper pattern.
   *
   * (Contract note: `GapCluster` has no field for this, so it is derived, never stored.)
   */
  singleton: boolean;
}

/** True iff the cluster stands on a single shopper's question. */
export function isSingletonCluster(cluster: Pick<GapCluster, 'memberGapIds'>): boolean {
  return cluster.memberGapIds.length === 1;
}

/**
 * The grouping step, without ids or labels. Exposed so tests (and the UI's preview) can inspect
 * membership on its own.
 */
export function groupGaps(
  gaps: readonly GapEvent[],
  config: GapAnalysisConfig,
  space: GapVectorSpace = buildVectorSpace(gaps, config)
): GapGroup[] {
  const ids = space.gapIds;
  const n = ids.length;
  if (n === 0) return [];

  // Base pairwise similarity, in canonical (gapId-ascending) index space.
  const base: number[][] = [];
  for (let i = 0; i < n; i++) {
    base.push(new Array<number>(n).fill(0));
  }
  for (let i = 0; i < n; i++) {
    const a = space.vectors.get(ids[i]);
    for (let j = i + 1; j < n; j++) {
      const b = space.vectors.get(ids[j]);
      const sim = a && b ? cosine(a, b) : 0;
      base[i][j] = sim;
      base[j][i] = sim;
    }
  }

  // Groups start as singletons in gapId order; `linkage` is the complete-linkage matrix.
  const members: GapId[][] = ids.map((id) => [id]);
  const alive: boolean[] = ids.map(() => true);
  const linkage = base.map((row) => [...row]);

  for (;;) {
    let bestA = -1;
    let bestB = -1;
    let bestSim = -1;
    for (let a = 0; a < n; a++) {
      if (!alive[a]) continue;
      for (let b = a + 1; b < n; b++) {
        if (!alive[b]) continue;
        // Strictly greater only: ties keep the earlier pair, which is the pair with the
        // lowest gapId and then the lowest gapId of the other cluster.
        if (linkage[a][b] > bestSim) {
          bestSim = linkage[a][b];
          bestA = a;
          bestB = b;
        }
      }
    }
    if (bestA === -1 || bestSim < config.similarityThreshold) break;

    members[bestA] = [...members[bestA], ...members[bestB]].sort(compareStrings);
    members[bestB] = [];
    alive[bestB] = false;
    for (let c = 0; c < n; c++) {
      if (!alive[c] || c === bestA) continue;
      const merged = Math.min(linkage[bestA][c], linkage[bestB][c]);
      linkage[bestA][c] = merged;
      linkage[c][bestA] = merged;
    }
  }

  const groups: GapGroup[] = [];
  for (let i = 0; i < n; i++) {
    if (!alive[i]) continue;
    groups.push({ memberGapIds: members[i], singleton: members[i].length === 1 });
  }
  // Presentation order: biggest patterns first, ties by lowest member gapId. Deterministic
  // either way — this ordering only decides which cluster is read first.
  return groups.sort((a, b) =>
    b.memberGapIds.length !== a.memberGapIds.length
      ? b.memberGapIds.length - a.memberGapIds.length
      : compareStrings(a.memberGapIds[0], b.memberGapIds[0])
  );
}

/**
 * Identity for the produced clusters. `runAnalysis` passes ids from the injected factory so that
 * every AnalysisRun gets fresh, unique ClusterIds (clusters are insert-only in the store, and a
 * re-run that reused an id would collide with the frozen history it is supposed to extend).
 */
export interface ClusterBinding {
  workspaceId: WorkspaceId;
  analysisRunId: AnalysisRunId;
  nextClusterId: (input: { index: number; memberGapIds: readonly GapId[] }) => ClusterId;
}

/**
 * Default binding for standalone use (previews, tests): content-addressed cluster ids and an
 * explicit `unsaved` analysis-run id, so an unsaved result can never be mistaken for a stored one.
 */
export function previewBinding(gaps: readonly GapEvent[]): ClusterBinding {
  return {
    workspaceId: (gaps[0]?.workspaceId ?? ('' as WorkspaceId)) as WorkspaceId,
    analysisRunId: makeAnalysisRunId('analysis_unsaved'),
    nextClusterId: ({ memberGapIds }) =>
      makeClusterId(`cls_${canonicalHash([...memberGapIds])}`),
  };
}

export function clusterGaps(
  gaps: readonly GapEvent[],
  config: GapAnalysisConfig,
  binding: ClusterBinding = previewBinding(gaps)
): GapCluster[] {
  const space = buildVectorSpace(gaps, config);
  const gapsById = new Map<GapId, GapEvent>(gaps.map((g) => [g.id, g]));
  return groupGaps(gaps, config, space).map((group, index) => {
    const labelling = labelCluster(group.memberGapIds, gapsById, space, config);
    return {
      id: binding.nextClusterId({ index, memberGapIds: group.memberGapIds }),
      workspaceId: binding.workspaceId,
      analysisRunId: binding.analysisRunId,
      label: labelling.label,
      topTerms: labelling.topTerms,
      memberGapIds: group.memberGapIds,
      exemplarQuestions: labelling.exemplarQuestions,
      suggestedFactKeys: labelling.suggestedFactKeys,
      status: 'open' as const,
    };
  });
}
