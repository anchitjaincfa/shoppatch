/**
 * The comparison view-model.
 *
 * The property that matters most here is not layout, it is AGREEMENT: the change shown next to
 * a scenario in the Tests UI is read from the same `summary` the promotion gate reads. If those
 * two could diverge, an operator could be looking at a green screen while the gate blocks — or,
 * far worse, at a green screen while a regression ships.
 */

import { describe, expect, it } from 'vitest';
import { evalRunId, iso, botId } from '@/core/ids';
import { runEval } from '@/core/evals/runner';
import { buildEvalDiff } from '@/core/evals/diff';
import {
  ARTICLE_IDS,
  BASE_VERSION,
  CANDIDATE_VERSION,
  FACT_IDS,
  FACT_KEYS,
  SCENARIO_IDS,
  WS,
  makeManifest,
  makeScenario,
  makeSuiteVersion,
  overlay,
} from './fixtures';

const BOT_ID = botId('bot_eval_test');
const CREATED = iso('2026-02-01T00:00:00.000Z');

const returnsScenario = makeScenario({
  id: SCENARIO_IDS.returns,
  name: 'Returns window is answered and cited',
  shopperUtterances: ['what is your return policy'],
  assertions: [
    { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
    { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow } },
  ],
});

const shippingScenario = makeScenario({
  id: SCENARIO_IDS.shipping,
  name: 'International shipping is answered',
  shopperUtterances: ['do you ship to other countries'],
  assertions: [
    { scope: 'final', assertion: { kind: 'must_cite_article', articleId: ARTICLE_IDS.shipping } },
  ],
});

const suite = makeSuiteVersion([returnsScenario, shippingScenario]);

/** Base answers returns; the candidate has returns.window revoked, so it regresses. */
function regressedRun() {
  return runEval({
    id: evalRunId('run_diff'),
    workspaceId: WS,
    botId: BOT_ID,
    base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
    candidate: {
      versionId: CANDIDATE_VERSION,
      manifest: makeManifest(),
      overlay: overlay([FACT_IDS.returnsWindow], 2),
    },
    suiteVersion: suite,
    createdAt: CREATED,
  });
}

describe('buildEvalDiff', () => {
  const run = regressedRun();
  const diff = buildEvalDiff(run, suite.scenarios);

  it('carries the run identity and the gate verdict', () => {
    expect(diff.evalRunId).toBe(run.id);
    expect(diff.suiteVersionId).toBe(suite.id);
    expect(diff.hasCandidate).toBe(true);
    expect(diff.promotable).toBe(false);
    expect(diff.summary).toBe(run.summary);
  });

  it('classifies every scenario exactly as the summary does — screen and gate cannot disagree', () => {
    const regressed = diff.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.returns);
    const unchanged = diff.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.shipping);

    expect(regressed?.change).toBe('regressed');
    expect(regressed?.blocksPromotion).toBe(true);
    expect(unchanged?.change).toBe('unchanged_pass');
    expect(unchanged?.blocksPromotion).toBe(false);

    for (const scenario of diff.scenarios) {
      const inSummary = run.summary.regressedScenarioIds.includes(scenario.scenarioId);
      expect(scenario.change === 'regressed').toBe(inSummary);
    }
  });

  it('shows base vs candidate outcome per scenario', () => {
    const regressed = diff.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.returns);
    expect(regressed?.basePassed).toBe(true);
    expect(regressed?.candidatePassed).toBe(false);
    expect(regressed?.name).toBe('Returns window is answered and cited');
    expect(regressed?.origin).toBe('seed');
  });

  it('names which assertions changed state, and only those', () => {
    const regressed = diff.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.returns);
    expect(regressed?.assertions).toHaveLength(2);
    // Revoking the fact takes the turn from 'respond' to 'abstain', so BOTH assertions move.
    expect(regressed?.changedAssertions.map((a) => a.index)).toEqual([0, 1]);
    expect(regressed?.assertions.map((a) => a.label)).toEqual([
      "final: must_have_outcome('respond')",
      "final: must_cite_fact('returns.window')",
    ]);

    for (const changed of regressed?.changedAssertions ?? []) {
      expect(changed.change).toBe('regressed');
      expect(changed.base?.passed).toBe(true);
      expect(changed.candidate?.passed).toBe(false);
      // The full structured evidence rides along for the detail panel.
      expect(changed.candidate?.evidence.actual).toBeTruthy();
      expect(changed.candidate?.detail).toBeTruthy();
    }

    // A scenario whose assertions all hold on both sides reports nothing changed.
    const unchanged = diff.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.shipping);
    expect(unchanged?.assertions.every((a) => a.change === 'unchanged_pass')).toBe(true);
    expect(unchanged?.changedAssertions).toEqual([]);
  });

  it('pairs the rendered text of both sides, turn by turn', () => {
    const regressed = diff.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.returns);
    expect(regressed?.baseRenderedText).toHaveLength(1);
    expect(regressed?.candidateRenderedText).toHaveLength(1);
    expect(regressed?.baseRenderedText[0]).toContain('30 days');
    expect(regressed?.candidateRenderedText[0]).not.toContain('30 days');

    const turn = regressed?.turns[0];
    expect(turn?.turnIndex).toBe(0);
    expect(turn?.utterance).toBe('what is your return policy');
    expect(turn?.textChanged).toBe(true);
    expect(turn?.outcomeChanged).toBe(true);
    expect(turn?.actsChanged).toBe(true);
    expect(turn?.base?.outcome).toBe('respond');
    expect(turn?.candidate?.outcome).toBe('abstain');
    expect(turn?.candidate?.reasonCode).toBe('fact_revoked');
    expect(turn?.base?.citations).toHaveLength(1);
    expect(turn?.candidate?.citations).toHaveLength(0);
  });

  it('reports no per-turn change where behaviour is identical', () => {
    const unchanged = diff.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.shipping);
    const turn = unchanged?.turns[0];
    expect(turn?.textChanged).toBe(false);
    expect(turn?.outcomeChanged).toBe(false);
    expect(turn?.actsChanged).toBe(false);
    expect(unchanged?.changedAssertions).toEqual([]);
  });

  it('leads with regressions, then fixes', () => {
    expect(diff.changedScenarios.map((s) => s.scenarioId)).toEqual([SCENARIO_IDS.returns]);
    expect(diff.changedScenarios[0].change).toBe('regressed');
  });

  it('preserves the frozen suite order', () => {
    expect(diff.scenarios.map((s) => s.scenarioId)).toEqual([
      SCENARIO_IDS.returns,
      SCENARIO_IDS.shipping,
    ]);
  });

  it('handles a baseline-only run without inventing a candidate side', () => {
    const baseline = runEval({
      id: evalRunId('run_baseline'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
      suiteVersion: suite,
      createdAt: CREATED,
    });
    const view = buildEvalDiff(baseline, suite.scenarios);

    expect(view.hasCandidate).toBe(false);
    expect(view.promotable).toBe(true);
    for (const scenario of view.scenarios) {
      expect(scenario.candidatePassed).toBeNull();
      expect(scenario.candidateRenderedText).toEqual([]);
      for (const turn of scenario.turns) {
        expect(turn.candidate).toBeNull();
        // An absent side is not a change.
        expect(turn.textChanged).toBe(false);
        expect(turn.outcomeChanged).toBe(false);
      }
      for (const assertion of scenario.assertions) {
        expect(assertion.change).toBe('base_only');
        expect(assertion.changed).toBe(false);
      }
    }
  });

  it('is pure data — no functions, safe to serialize into a page payload', () => {
    const serialized = JSON.stringify(diff);
    expect(serialized.length).toBeGreaterThan(0);
    expect(JSON.parse(serialized).scenarios).toHaveLength(2);
  });

  it('surfaces a scenario present in the results but missing from the suite snapshot', () => {
    const view = buildEvalDiff(run, [returnsScenario]);
    expect(view.scenarios.map((s) => s.scenarioId)).toContain(SCENARIO_IDS.shipping);
    const orphan = view.scenarios.find((s) => s.scenarioId === SCENARIO_IDS.shipping);
    // Named by id rather than dropped, and its transcript is empty because the utterances are gone.
    expect(orphan?.name).toBe(String(SCENARIO_IDS.shipping));
    expect(orphan?.turns[0]?.utterance).toBe('');
  });
});
