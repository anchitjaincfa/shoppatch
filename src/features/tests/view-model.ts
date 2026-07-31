/**
 * Adapters between the core comparison view-model and the React contract.
 *
 * `buildEvalDiff` in core/evals/diff.ts is the authority: it reads the classification straight
 * off `run.summary`, which is the same field the promotion gate reads. Nothing in this file
 * re-derives a verdict — it only reshapes and selects.
 */

import type { EvalDiff, ScenarioDiff } from '@/core/evals/diff';
import type { ScenarioComparison } from '@/lib/workspace/contract';
import type {
  BrainVersion,
  EvalRun,
  EvalSuiteVersion,
  RuntimeSnapshotRef,
  VersionId,
} from '@/core/types';

/**
 * The `ScenarioComparison` shape declared in the React contract. `changedAssertions` carries
 * the base result and, when a candidate ran, the candidate result at the same position — the
 * pairing is positional because both sides came from the same frozen assertion array.
 */
export function toScenarioComparisons(diff: EvalDiff): ScenarioComparison[] {
  return diff.scenarios.map((s) => toScenarioComparison(s));
}

export function toScenarioComparison(s: ScenarioDiff): ScenarioComparison {
  return {
    scenarioId: String(s.scenarioId),
    name: s.name,
    baseP: s.basePassed ?? false,
    candidateP: s.candidatePassed,
    status: normalizeStatus(s),
    baseText: s.baseRenderedText.join('\n\n'),
    candidateText: s.candidatePassed === null && s.candidateRenderedText.length === 0
      ? null
      : s.candidateRenderedText.join('\n\n'),
    changedAssertions: s.changedAssertions.flatMap((a) =>
      a.base === null ? [] : [{ assertion: a.assertion, base: a.base, candidate: a.candidate }]
    ),
  };
}

/**
 * The contract's status union is narrower than the core `ChangeKind` — it has no
 * 'base_only'/'candidate_only', which only occur when a run's results and its suite version
 * disagree. Those map to the honest nearest neighbour rather than being dropped.
 */
function normalizeStatus(s: ScenarioDiff): ScenarioComparison['status'] {
  switch (s.change) {
    case 'fixed':
    case 'regressed':
    case 'unchanged_pass':
    case 'unchanged_fail':
      return s.change;
    case 'base_only':
      return s.basePassed ? 'unchanged_pass' : 'unchanged_fail';
    case 'candidate_only':
      return s.candidatePassed ? 'unchanged_pass' : 'unchanged_fail';
  }
}

export interface VersionLabel {
  id: VersionId | null;
  label: string;
  manifestHash: string;
  overlayGeneration: number | null;
}

export function labelSnapshot(
  ref: RuntimeSnapshotRef | null,
  versions: readonly BrainVersion[]
): VersionLabel {
  if (!ref) {
    return { id: null, label: 'No candidate', manifestHash: '', overlayGeneration: null };
  }
  const version = versions.find((v) => v.id === ref.versionId) ?? null;
  return {
    id: ref.versionId,
    label: version?.label ?? String(ref.versionId),
    manifestHash: String(ref.manifestHash),
    overlayGeneration: ref.overlayGeneration,
  };
}

/** Runs, newest first. `listEvalRuns` returns ascending by (createdAt, id). */
export function runsNewestFirst(runs: readonly EvalRun[]): EvalRun[] {
  return runs.slice().reverse();
}

export function suiteVersionForRun(
  run: EvalRun,
  suiteVersions: readonly EvalSuiteVersion[]
): EvalSuiteVersion | null {
  return suiteVersions.find((v) => v.id === run.suiteVersionId) ?? null;
}

/** Engine versions as label/value pairs, in a stable order. */
export function engineRows(engine: EvalRun['engine']): { label: string; value: string }[] {
  return [
    { label: 'Retriever', value: engine.retriever },
    { label: 'Renderer', value: engine.renderer },
    { label: 'Slot extractor', value: engine.slotExtractor },
    { label: 'Guardrails', value: engine.guardrails },
    { label: 'Assertions', value: engine.assertions },
  ];
}
