/**
 * The before/after comparison VIEW-MODEL.
 *
 * Pure data. No React, no formatting decisions that belong to a component, no colours. The
 * Tests UI renders this; it does not recompute it. That separation is the point: the change
 * classification shown to an operator is READ FROM `run.summary`, the same field the promotion
 * gate reads, so the screen and the gate can never disagree about whether something regressed.
 *
 * Assertion results are paired POSITIONALLY between base and candidate, because both sides were
 * produced from the same immutable `Scenario.assertions` array inside the same frozen suite
 * version. If the two sides ever differ in length — which would mean the suite was not frozen —
 * the extra entries surface as 'base_only'/'candidate_only' rather than being dropped.
 */

import type {
  Act,
  AssertionResult,
  DecisionFrame,
  EvalResult,
  EvalRun,
  EvalRunId,
  EvalSummary,
  FactCitation,
  Outcome,
  ReasonCode,
  Scenario,
  ScenarioId,
  ScopedAssertion,
  SegmentId,
  SuiteVersionId,
} from '@/core/types';
import { describeAssertion } from './assert';

export type ChangeKind =
  | 'fixed'
  | 'regressed'
  | 'unchanged_pass'
  | 'unchanged_fail'
  | 'base_only'
  | 'candidate_only';

/** What one turn looked like on one side of the comparison. */
export interface TurnView {
  renderedText: string;
  outcome: Outcome;
  reasonCode: ReasonCode;
  acts: Act[];
  segmentIds: SegmentId[];
  citations: FactCitation[];
}

export interface TurnDiff {
  turnIndex: number;
  /** The shopper utterance that produced this turn, from the frozen scenario. */
  utterance: string;
  base: TurnView | null;
  candidate: TurnView | null;
  /** All false when there is no candidate — an absent side is not a change. */
  textChanged: boolean;
  outcomeChanged: boolean;
  actsChanged: boolean;
}

export interface AssertionDiff {
  /** Position in `Scenario.assertions`. Stable across base and candidate. */
  index: number;
  assertion: ScopedAssertion;
  /** Deterministic human-readable label, e.g. "final: must_cite_fact('returns.window')". */
  label: string;
  base: AssertionResult | null;
  candidate: AssertionResult | null;
  change: ChangeKind;
  /** True only when the pass/fail STATE differs — not when only the wording of a detail moved. */
  changed: boolean;
}

export interface ScenarioDiff {
  scenarioId: ScenarioId;
  name: string;
  origin: Scenario['origin'];
  basePassed: boolean | null;
  candidatePassed: boolean | null;
  change: ChangeKind;
  /** Non-empty ⇒ this scenario is why a promotion is blocked. */
  blocksPromotion: boolean;
  assertions: AssertionDiff[];
  /** The subset whose pass/fail state moved — what the UI leads with. */
  changedAssertions: AssertionDiff[];
  turns: TurnDiff[];
  /** Rendered text of every turn on each side, for a side-by-side transcript. */
  baseRenderedText: string[];
  candidateRenderedText: string[];
}

export interface EvalDiff {
  evalRunId: EvalRunId;
  suiteVersionId: SuiteVersionId;
  summary: EvalSummary;
  hasCandidate: boolean;
  /** Mirrors `summary.regressedScenarioIds.length === 0`; stated once so the UI cannot re-derive it wrongly. */
  promotable: boolean;
  scenarios: ScenarioDiff[];
  /** Regressions first, then fixes — the order an operator needs to triage in. */
  changedScenarios: ScenarioDiff[];
}

/**
 * Build the comparison view-model for a completed run.
 *
 * `scenarios` is the frozen suite version's scenario snapshot — needed for names, origins and
 * the shopper utterances, none of which are duplicated into EvalResult. A run whose results
 * reference a scenario absent from that list still appears, with an empty transcript, rather
 * than being silently dropped.
 */
export function buildEvalDiff(run: EvalRun, scenarios: readonly Scenario[]): EvalDiff {
  const byId = new Map<ScenarioId, Scenario>();
  for (const s of scenarios) byId.set(s.id, s);

  const baseResults = indexResults(run.results, 'base');
  const candidateResults = indexResults(run.results, 'candidate');
  const hasCandidate = run.candidate !== null;

  // Summary-driven classification: identical inputs to the promotion gate's own decision.
  const classification = new Map<ScenarioId, ChangeKind>();
  for (const id of run.summary.fixedScenarioIds) classification.set(id, 'fixed');
  for (const id of run.summary.regressedScenarioIds) classification.set(id, 'regressed');
  for (const id of run.summary.unchangedPassScenarioIds) classification.set(id, 'unchanged_pass');
  for (const id of run.summary.unchangedFailScenarioIds) classification.set(id, 'unchanged_fail');

  const order = orderedScenarioIds(scenarios, run.results);

  const diffs = order.map((id) => {
    const scenario = byId.get(id) ?? null;
    const base = baseResults.get(id) ?? null;
    const candidate = candidateResults.get(id) ?? null;
    const change =
      classification.get(id) ??
      classify(base?.passed ?? null, hasCandidate ? (candidate?.passed ?? null) : null);

    const assertions = diffAssertions(
      scenario?.assertions ?? [],
      base?.assertionResults ?? [],
      candidate?.assertionResults ?? [],
      hasCandidate
    );

    return {
      scenarioId: id,
      name: scenario?.name ?? String(id),
      origin: scenario?.origin ?? 'seed',
      basePassed: base?.passed ?? null,
      candidatePassed: hasCandidate ? (candidate?.passed ?? null) : null,
      change,
      blocksPromotion: change === 'regressed',
      assertions,
      changedAssertions: assertions.filter((a) => a.changed),
      turns: diffTurns(
        scenario?.shopperUtterances ?? [],
        base?.frames ?? [],
        candidate?.frames ?? [],
        hasCandidate
      ),
      baseRenderedText: (base?.frames ?? []).map((f) => f.renderedText),
      candidateRenderedText: (candidate?.frames ?? []).map((f) => f.renderedText),
    } satisfies ScenarioDiff;
  });

  const changedScenarios = [
    ...diffs.filter((d) => d.change === 'regressed'),
    ...diffs.filter((d) => d.change === 'fixed'),
  ];

  return {
    evalRunId: run.id,
    suiteVersionId: run.suiteVersionId,
    summary: run.summary,
    hasCandidate,
    promotable: run.summary.regressedScenarioIds.length === 0,
    scenarios: diffs,
    changedScenarios,
  };
}

// ═══════════════════════════ internals ═══════════════════════════

function diffAssertions(
  assertions: readonly ScopedAssertion[],
  base: readonly AssertionResult[],
  candidate: readonly AssertionResult[],
  hasCandidate: boolean
): AssertionDiff[] {
  const length = Math.max(assertions.length, base.length, candidate.length);
  const out: AssertionDiff[] = [];

  for (let index = 0; index < length; index += 1) {
    const b = base[index] ?? null;
    const c = candidate[index] ?? null;
    const scoped = assertions[index] ?? b?.assertion ?? c?.assertion ?? null;
    if (scoped === null) continue;

    const change = classify(b?.passed ?? null, hasCandidate ? (c?.passed ?? null) : null);
    out.push({
      index,
      assertion: scoped,
      label: describeAssertion(scoped),
      base: b,
      candidate: c,
      change,
      changed: change === 'fixed' || change === 'regressed',
    });
  }
  return out;
}

function diffTurns(
  utterances: readonly string[],
  base: readonly DecisionFrame[],
  candidate: readonly DecisionFrame[],
  hasCandidate: boolean
): TurnDiff[] {
  const length = Math.max(utterances.length, base.length, candidate.length);
  const out: TurnDiff[] = [];

  for (let turnIndex = 0; turnIndex < length; turnIndex += 1) {
    const b = base[turnIndex] ?? null;
    const c = candidate[turnIndex] ?? null;
    const baseView = b ? view(b) : null;
    const candidateView = c ? view(c) : null;
    const comparable = hasCandidate && baseView !== null && candidateView !== null;

    out.push({
      turnIndex,
      utterance: utterances[turnIndex] ?? '',
      base: baseView,
      candidate: candidateView,
      textChanged: comparable ? baseView.renderedText !== candidateView.renderedText : false,
      outcomeChanged: comparable ? baseView.outcome !== candidateView.outcome : false,
      actsChanged: comparable
        ? baseView.acts.join(',') !== candidateView.acts.join(',')
        : false,
    });
  }
  return out;
}

function view(frame: DecisionFrame): TurnView {
  return {
    renderedText: frame.renderedText,
    outcome: frame.outcome,
    reasonCode: frame.reasonCode,
    acts: [...frame.acts],
    segmentIds: frame.segments.map((s) => s.id),
    citations: frame.segments.flatMap((s) => (s.source.kind === 'fact' ? [s.source.citation] : [])),
  };
}

function classify(base: boolean | null, candidate: boolean | null): ChangeKind {
  if (base === null && candidate === null) return 'unchanged_fail';
  if (candidate === null) return 'base_only';
  if (base === null) return 'candidate_only';
  if (!base && candidate) return 'fixed';
  if (base && !candidate) return 'regressed';
  return base ? 'unchanged_pass' : 'unchanged_fail';
}

function indexResults(
  results: readonly EvalResult[],
  variant: EvalResult['variant']
): Map<ScenarioId, EvalResult> {
  const map = new Map<ScenarioId, EvalResult>();
  for (const r of results) if (r.variant === variant) map.set(r.scenarioId, r);
  return map;
}

/** Suite order first (that is the frozen order), then anything only the results mention. */
function orderedScenarioIds(
  scenarios: readonly Scenario[],
  results: readonly EvalResult[]
): ScenarioId[] {
  const ids = new Set<ScenarioId>();
  for (const s of scenarios) ids.add(s.id);
  for (const r of results) ids.add(r.scenarioId);
  return [...ids];
}
