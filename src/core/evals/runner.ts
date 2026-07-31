/**
 * THE SCENARIO RUNNER AND THE PROMOTION GATE'S ARITHMETIC.
 *
 * `runScenario` drives the SAME `runTurn` the live bot and the browser demo call. There is no
 * eval-only code path, no test double, no mocked retrieval — that is precisely what makes a
 * before/after comparison a proof rather than a claim about a lookalike.
 *
 * `runEval` runs the frozen suite against base and candidate and partitions the scenarios into
 * four disjoint, exhaustive sets. One of them, `regressedScenarioIds`, BLOCKS promotion
 * downstream: not a warning, not overridable. Its computation is therefore stated once, in
 * `summarizeResults`, in the simplest form that can be exhaustively tested:
 *
 *     failed on base, passes on candidate  → fixed
 *     passed on base, fails on candidate   → REGRESSED   (blocks)
 *     passed on both                       → unchangedPass
 *     failed on both                       → unchangedFail
 *
 * Reproducibility: `runTurn` is pure over (immutable manifest snapshot, pinned overlay, state,
 * message), and every id, hash and ordering below is derived rather than generated. Running the
 * same input twice produces an identical `summaryHash`. Nothing here reads a clock — `createdAt`
 * is supplied by the caller — and nothing here reads current stock, current facts, or anything
 * else that could differ between the moment of the run and the moment of the audit.
 */

import { canonicalHash } from '@/core/hash';
import { ENGINE } from '@/core/engine-version';
import { runTurn, type RuntimeOptions } from '@/core/runtime';
import type {
  BotId,
  BrainManifest,
  ContentHash,
  ConversationState,
  DecisionFrame,
  EvalResult,
  EvalRun,
  EvalRunId,
  EvalSuiteVersion,
  EvalSummary,
  Iso8601,
  Message,
  PatchId,
  RevocationOverlay,
  RuntimeSnapshotRef,
  Scenario,
  ScenarioId,
  VersionId,
  WorkspaceId,
} from '@/core/types';
import { evaluateAssertions } from './assert';

/** Purely a performance affordance plus explicit copy wiring; never changes behaviour. */
export type RunScenarioOptions = RuntimeOptions;

// ═══════════════════════════ one scenario ═══════════════════════════

/**
 * Drive one scenario end to end.
 *
 * Conversation state is threaded exactly as the live chat surface threads it: slots start from
 * the scenario's `initialSlots`, the playbook starts from the scenario's `playbookId` (so a
 * scenario can open mid-flow), and each turn's `stateAfter` becomes the next turn's
 * `stateBefore`. History excludes the current message, per RuntimeInput.
 *
 * Never throws for assertion reasons; a `runTurn` that throws is a manifest defect and is
 * allowed to propagate, because silently scoring a broken manifest as "no regressions" would be
 * the worst possible outcome for a promotion gate.
 */
export function runScenario(
  manifest: BrainManifest,
  overlay: RevocationOverlay,
  scenario: Scenario,
  variant: EvalResult['variant'] = 'base',
  options: RunScenarioOptions = {}
): EvalResult {
  const frames: DecisionFrame[] = [];
  const history: Pick<Message, 'role' | 'text'>[] = [];

  let state: ConversationState = {
    activePlaybookId: scenario.playbookId,
    slots: { ...scenario.initialSlots },
    turnNumber: 0,
    handledObjections: [],
  };

  for (const utterance of scenario.shopperUtterances) {
    const { stateAfter, frame } = runTurn(
      {
        manifest,
        overlay,
        stateBefore: state,
        shopperMessage: utterance,
        history: [...history],
      },
      options
    );
    frames.push(frame);
    history.push({ role: 'shopper', text: utterance });
    history.push({ role: 'bot', text: frame.renderedText });
    state = stateAfter;
  }

  // The pinned snapshot travels with the frames: grounding must resolve citations against the
  // SAME immutable manifest the runtime read, never against whatever is current.
  const assertionResults = evaluateAssertions(scenario.assertions, frames, {
    facts: manifest.facts,
  });

  return {
    scenarioId: scenario.id,
    variant,
    frames,
    assertionResults,
    passed: assertionResults.every((r) => r.passed),
  };
}

// ═══════════════════════════ a full run ═══════════════════════════

/** One side of the comparison. `manifestHash` is derived when the caller does not pin one. */
export interface EvalVariantInput {
  versionId: VersionId;
  manifest: BrainManifest;
  /** Pinned by generation so reproducibility is not quietly lost to live revocation. */
  overlay: RevocationOverlay;
  manifestHash?: ContentHash;
}

export interface RunEvalInput {
  id: EvalRunId;
  workspaceId: WorkspaceId;
  botId: BotId;
  base: EvalVariantInput;
  /** Absent for a baseline-only run (e.g. "what does the current bot score today?"). */
  candidate?: EvalVariantInput | null;
  suiteVersion: EvalSuiteVersion;
  patchId?: PatchId | null;
  patchRevision?: number | null;
  /** Supplied by the caller: core/ contains no clock. */
  createdAt: Iso8601;
  options?: RunScenarioOptions;
}

export function runEval(input: RunEvalInput): EvalRun {
  const scenarios = input.suiteVersion.scenarios;
  const candidate = input.candidate ?? null;

  /**
   * A PRE-BUILT INDEX IS DISCARDED HERE, DELIBERATELY.
   *
   * `options` is shared by both variants, so an `index` passed in would be built from ONE
   * manifest and then used to retrieve against BOTH. A caller who passed the base index —
   * which is the natural thing to have on hand — would make every article the candidate
   * ADDS unreachable during candidate evaluation. The run then reports "unchanged, no
   * regressions" for behaviour it never exercised, and that clean result is precisely what
   * unlocks approval and promotion.
   *
   * That is the worst failure this system can have: the gate passing something it did not
   * test. It happened once. Rather than document the hazard, the API now refuses it — each
   * variant builds its own index from its own manifest. Re-indexing a small article corpus
   * is cheap; a silently untested promotion is not.
   */
  const { index: _discardedSharedIndex, ...options } = input.options ?? {};
  void _discardedSharedIndex;

  const baseResults = scenarios.map((s) =>
    runScenario(input.base.manifest, input.base.overlay, s, 'base', options)
  );
  const candidateResults = candidate
    ? scenarios.map((s) =>
        runScenario(candidate.manifest, candidate.overlay, s, 'candidate', options)
      )
    : [];

  const summary = summarizeResults(
    scenarios.map((s) => s.id),
    passMap(baseResults),
    candidate ? passMap(candidateResults) : null
  );

  const base = snapshotRef(input.base);
  const candidateRef = candidate ? snapshotRef(candidate) : null;
  const results = [...baseResults, ...candidateResults];

  return {
    id: input.id,
    workspaceId: input.workspaceId,
    botId: input.botId,
    patchId: input.patchId ?? null,
    patchRevision: input.patchRevision ?? null,
    base,
    candidate: candidateRef,
    suiteVersionId: input.suiteVersion.id,
    suiteContentHash: input.suiteVersion.contentHash,
    engine: ENGINE,
    results,
    summary,
    summaryHash: computeSummaryHash({
      base,
      candidate: candidateRef,
      suiteVersionId: input.suiteVersion.id,
      suiteContentHash: input.suiteVersion.contentHash,
      summary,
      results,
    }),
    createdAt: input.createdAt,
  };
}

/**
 * THE BLOCKING ARITHMETIC. Kept separate from the I/O of `runEval` so it can be tested
 * exhaustively against hand-written truth tables without running a single turn.
 *
 * The four sets are disjoint and exhaustive over the DISTINCT scenario ids of the suite: every
 * id lands in exactly one, so "unchanged" can never be quietly hiding a regression. Duplicate
 * ids in a suite are a suite-authoring defect; they are deduplicated here (first occurrence
 * wins) so that the partition property holds regardless.
 *
 * With no candidate there is nothing to compare against, so nothing changed: `fixed` and
 * `regressed` are empty and every scenario is unchanged-pass or unchanged-fail by its base
 * result. `candidatePassCount` mirrors `basePassCount` in that case, preserving the identities
 *
 *     basePassCount      === |regressed| + |unchangedPass|
 *     candidatePassCount === |fixed|     + |unchangedPass|
 *
 * which are exactly the invariants the tests assert. `EvalRun.candidate === null` is how a
 * consumer tells a baseline-only run apart from a no-change comparison.
 */
export function summarizeResults(
  scenarioIds: readonly ScenarioId[],
  base: ReadonlyMap<ScenarioId, boolean>,
  candidate: ReadonlyMap<ScenarioId, boolean> | null
): EvalSummary {
  const ids = [...new Set(scenarioIds)];

  const fixedScenarioIds: ScenarioId[] = [];
  const regressedScenarioIds: ScenarioId[] = [];
  const unchangedPassScenarioIds: ScenarioId[] = [];
  const unchangedFailScenarioIds: ScenarioId[] = [];

  let basePassCount = 0;
  let candidatePassCount = 0;

  for (const id of ids) {
    // A scenario with no result is a failure, not an absence. Fail closed.
    const b = base.get(id) === true;
    if (b) basePassCount += 1;

    if (candidate === null) {
      (b ? unchangedPassScenarioIds : unchangedFailScenarioIds).push(id);
      continue;
    }

    const c = candidate.get(id) === true;
    if (c) candidatePassCount += 1;

    if (!b && c) fixedScenarioIds.push(id);
    else if (b && !c) regressedScenarioIds.push(id);
    else if (b && c) unchangedPassScenarioIds.push(id);
    else unchangedFailScenarioIds.push(id);
  }

  return {
    totalScenarios: ids.length,
    basePassCount,
    candidatePassCount: candidate === null ? basePassCount : candidatePassCount,
    fixedScenarioIds,
    regressedScenarioIds,
    unchangedPassScenarioIds,
    unchangedFailScenarioIds,
  };
}

/** Non-empty `regressedScenarioIds` blocks promotion. Stated as a function so nobody re-derives it. */
export function isPromotable(summary: EvalSummary): boolean {
  return summary.regressedScenarioIds.length === 0;
}

/**
 * `summaryHash` SCOPE, named explicitly as core/hash.ts requires:
 *
 *   scope tag + both RuntimeSnapshotRefs (version, manifest hash, overlay generation)
 *   + the suite version and its content hash + the engine versions
 *   + the summary + a per-result digest (scenario, variant, pass, per-assertion pass, and the
 *     rendered text of every turn).
 *
 * Including the rendered text matters: two runs whose pass/fail counts coincide but whose
 * shopper-visible answers differ must NOT hash the same, because a PatchApproval signs this
 * hash and an approval must bind the behaviour that was actually reviewed.
 */
export function computeSummaryHash(input: {
  base: RuntimeSnapshotRef;
  candidate: RuntimeSnapshotRef | null;
  suiteVersionId: EvalSuiteVersion['id'];
  suiteContentHash: ContentHash;
  summary: EvalSummary;
  results: readonly EvalResult[];
}): ContentHash {
  return canonicalHash({
    scope: 'eval_run_summary_v1',
    base: input.base,
    candidate: input.candidate,
    suiteVersionId: input.suiteVersionId,
    suiteContentHash: input.suiteContentHash,
    engine: ENGINE,
    summary: input.summary,
    results: input.results.map((r) => ({
      scenarioId: r.scenarioId,
      variant: r.variant,
      passed: r.passed,
      assertions: r.assertionResults.map((a) => a.passed),
      renderedText: r.frames.map((f) => f.renderedText),
    })),
  });
}

function snapshotRef(variant: EvalVariantInput): RuntimeSnapshotRef {
  return {
    versionId: variant.versionId,
    manifestHash: variant.manifestHash ?? canonicalHash(variant.manifest),
    // Pinned, not implied: a revocation between two runs is a real behavioural difference and
    // must be visible in the record.
    overlayGeneration: variant.overlay.generation,
  };
}

function passMap(results: readonly EvalResult[]): ReadonlyMap<ScenarioId, boolean> {
  const map = new Map<ScenarioId, boolean>();
  for (const r of results) map.set(r.scenarioId, r.passed);
  return map;
}
