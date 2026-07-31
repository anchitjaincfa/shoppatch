/**
 * Gap-analysis configuration and algorithm version.
 *
 * Everything the clustering pipeline can be tuned by lives in ONE plain object, because
 * `AnalysisRun.configHash` is a hash over exactly this object: if a knob is not in here, a
 * run cannot honestly claim to record the settings it ran under.
 *
 * No knob here is a threshold on "confidence" or on "how likely this is a real gap". A gap is
 * a failure the runtime already recorded; these numbers only govern how gaps are GROUPED.
 */

/** Bump whenever grouping, labelling or vectorization semantics change. */
export const GAP_ALGORITHM_VERSION = 'gaps/agglomerative-complete@1';

export interface GapAnalysisConfig {
  /** Cosine similarity a merge must reach. Complete-linkage: every member pair must reach it. */
  similarityThreshold: number;
  /** Only 'complete' is implemented. Named so the hash records the choice explicitly. */
  linkage: 'complete';
  /**
   * Term-frequency weight given to a matched concept marker (see vectorize.ts). Concept
   * markers are code-owned closed-vocabulary terms; they are weighted above raw words so that
   * fourteen different phrasings of one question are not separated by incidental chatter.
   */
  conceptWeight: number;
  /** How many distinguishing terms `GapCluster.topTerms` carries. */
  maxTopTerms: number;
  /** How many of those terms are rendered into the human-readable label. */
  labelTermCount: number;
  /** Minimum lift (mean tf-idf in cluster − mean tf-idf in corpus) for a term to be a topTerm. */
  minTermLift: number;
  /** Cap on `GapCluster.exemplarQuestions`. */
  maxExemplars: number;
}

export const DEFAULT_GAP_ANALYSIS_CONFIG: GapAnalysisConfig = {
  similarityThreshold: 0.35,
  linkage: 'complete',
  conceptWeight: 6,
  maxTopTerms: 6,
  labelTermCount: 3,
  minTermLift: 0,
  maxExemplars: 4,
};

/** Explicit, locale-independent string ordering. `localeCompare` is banned in this module. */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
