/**
 * One analysis = one immutable AnalysisRun plus the clusters it produced.
 *
 * MEMBERSHIP IS FROZEN. `AnalysisRun.includedGapIds` is written out explicitly rather than
 * implied by a timestamp cutoff, because "every gap before T" is ambiguous the moment two gaps
 * share a timestamp — and a patch that cites a cluster must be able to prove exactly which
 * shopper questions it was drafted from, months later.
 *
 * Re-clustering therefore never edits a past run: `runAnalysis` is a pure function that
 * allocates a NEW AnalysisRunId and NEW ClusterIds from the injected id factory and returns new
 * objects. It reads no store and writes nothing, so there is no code path here that could mutate
 * an earlier run even by accident (the store's `saveAnalysis` is insert-only for the same reason).
 *
 * `configHash` records the exact knob settings the run used, and `algorithmVersion` the code
 * that read them — two runs over the same gaps that disagree are then explainable rather than
 * mysterious.
 */

import { canonicalHash } from '@/core/hash';
import { analysisRunId as makeAnalysisRunId, clusterId as makeClusterId, nowIso } from '@/core/ids';
import type { AnalysisRun, BotId, GapCluster, GapEvent, GapId, WorkspaceId } from '@/core/types';
import { clusterGaps } from './cluster';
import { compareStrings, GAP_ALGORITHM_VERSION, type GapAnalysisConfig } from './config';

/** Structurally satisfied by `IdFactory` from core/ids. Injected — never constructed here. */
export interface IdSource {
  next(prefix: string): string;
}

export interface AnalysisScope {
  workspaceId: WorkspaceId;
  botId: BotId;
}

export interface AnalysisResult {
  run: AnalysisRun;
  clusters: GapCluster[];
}

/**
 * @param gaps   the gap corpus to cluster. Only these ids become `includedGapIds`.
 * @param config tunables; hashed verbatim into `configHash`.
 * @param ids    injected id factory (deterministic in seeds and tests).
 * @param clock  injected `() => number`; nothing in this module calls Date.now().
 * @param scope  workspace/bot. Optional: derived from the corpus when it is non-empty.
 */
export function runAnalysis(
  gaps: readonly GapEvent[],
  config: GapAnalysisConfig,
  ids: IdSource,
  clock: () => number,
  scope?: AnalysisScope
): AnalysisResult {
  const first = [...gaps].sort((a, b) => compareStrings(a.id, b.id))[0];
  const resolvedScope: AnalysisScope | undefined =
    scope ?? (first ? { workspaceId: first.workspaceId, botId: first.botId } : undefined);
  if (!resolvedScope) {
    throw new Error('runAnalysis: an empty gap corpus needs an explicit { workspaceId, botId }');
  }

  const includedGapIds: GapId[] = gaps.map((g) => g.id).sort(compareStrings);
  const analysisRunId = makeAnalysisRunId(ids.next('ana'));

  const clusters = clusterGaps(gaps, config, {
    workspaceId: resolvedScope.workspaceId,
    analysisRunId,
    nextClusterId: () => makeClusterId(ids.next('cls')),
  });

  const run: AnalysisRun = {
    id: analysisRunId,
    workspaceId: resolvedScope.workspaceId,
    botId: resolvedScope.botId,
    includedGapIds,
    algorithmVersion: GAP_ALGORITHM_VERSION,
    configHash: canonicalHash(config),
    createdAt: nowIso(clock),
  };

  return { run, clusters };
}
