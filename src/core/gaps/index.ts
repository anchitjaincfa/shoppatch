/**
 * The gap-analysis engine: recorded runtime failures → named, evidence-linked clusters.
 *
 * Deterministic end to end. No LLM, no randomness, no ambient clock: ids and time are injected,
 * ordering is explicit, and the corpus only ever establishes WHICH question needs answering.
 */

export { GAP_ALGORITHM_VERSION, DEFAULT_GAP_ANALYSIS_CONFIG, compareStrings } from './config';
export type { GapAnalysisConfig } from './config';

export { deriveGapEvent, isGapReasonCode } from './derive';

export {
  CONCEPTS,
  SURFACE_SYNONYMS,
  buildVectorSpace,
  centroid,
  cosine,
  displayTerm,
  expandQuestion,
  weightOf,
} from './vectorize';
export type { ConceptDefinition, GapVectorSpace, SparseVector, WeightedTerm } from './vectorize';

export { clusterGaps, groupGaps, isSingletonCluster, previewBinding } from './cluster';
export type { ClusterBinding, GapGroup } from './cluster';

export {
  FACT_KEY_RULES,
  exemplarQuestions,
  labelCluster,
  suggestFactKeys,
  termLifts,
} from './label';
export type { ClusterLabeling, FactKeyRule, TermLift } from './label';

export { runAnalysis } from './analyze';
export type { AnalysisResult, AnalysisScope, IdSource } from './analyze';

export {
  computeGapMetrics,
  dailySeries,
  emptyReasonCounts,
  gapsByReasonCode,
  utcDay,
} from './metrics';
export type { ClusterVolume, DailyGapCount, GapMetrics, GapMetricsInput } from './metrics';
