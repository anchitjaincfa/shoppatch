/**
 * The scenario runner and the promotion gate's arithmetic.
 *
 * The star of this file is `regressedScenarioIds`. Downstream, a non-empty value BLOCKS
 * promotion — not a warning, not overridable — so it is tested from two directions:
 *
 *   1. exhaustively over the four truth-table combinations, asserting that the four sets
 *      PARTITION the scenario set exactly (disjoint AND exhaustive), so a regression can never
 *      hide inside "unchanged";
 *   2. end to end through the real `runTurn`, by revoking a fact that a passing scenario
 *      depends on and watching that scenario appear in `regressedScenarioIds` and NOWHERE else.
 *
 * The other load-bearing property is reproducibility: the same inputs must yield an identical
 * `summaryHash`, because a PatchApproval signs that hash.
 */

import { describe, expect, it } from 'vitest';
import { evalRunId, iso, patchId, scenarioId, versionId, workspaceId, botId } from '@/core/ids';
import { runEval, runScenario, summarizeResults, isPromotable } from '@/core/evals/runner';
import type { EvalSummary, ScenarioId } from '@/core/types';
import {
  ARTICLE_IDS,
  BASE_VERSION,
  CANDIDATE_VERSION,
  ESCALATION_TRIGGER_ID,
  FACT_IDS,
  FACT_KEYS,
  PLAYBOOK_ID,
  PRODUCT_IDS,
  SCENARIO_IDS,
  SLOT_NAMES,
  WS,
  makeManifest,
  makeScenario,
  makeSuiteVersion,
  overlay,
} from './fixtures';

const BOT_ID = botId('bot_eval_test');
const CREATED = iso('2026-02-01T00:00:00.000Z');

// ═══════════════════════════ driving one scenario ═══════════════════════════

describe('runScenario', () => {
  it('drives every utterance in order and collects one frame per turn', () => {
    const scenario = makeScenario({
      id: SCENARIO_IDS.returns,
      name: 'Returns window',
      shopperUtterances: ['what is your return policy', 'and can I speak to a human'],
      assertions: [
        { scope: { turn: 0 }, assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow } },
        { scope: 'final', assertion: { kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_ID } },
      ],
    });

    const result = runScenario(makeManifest(), overlay(), scenario);

    expect(result.frames).toHaveLength(2);
    expect(result.frames[0].reasonCode).toBe('answered_from_article');
    expect(result.frames[1].outcome).toBe('escalate');
    expect(result.assertionResults).toHaveLength(2);
    expect(result.passed).toBe(true);
    expect(result.variant).toBe('base');
    expect(result.scenarioId).toBe(SCENARIO_IDS.returns);
  });

  it('threads conversation state across turns, starting from initialSlots', () => {
    const scenario = makeScenario({
      id: SCENARIO_IDS.clarify,
      playbookId: null,
      // Only 'size' is pre-filled, so the first turn must ask for the other declared slot.
      initialSlots: { [SLOT_NAMES.size]: '11' },
      shopperUtterances: ['I need running shoes', 'trail'],
    });

    const result = runScenario(makeManifest(), overlay(), scenario);

    expect(result.frames[0].slotsBefore[SLOT_NAMES.size]).toBe('11');
    expect(result.frames[0].outcome).toBe('clarify');
    expect(result.frames[0].askedSlot).toBe(SLOT_NAMES.surface);
    // Turn 1 answers it: the slot survives into the next turn's state.
    expect(result.frames[1].slotsAfter[SLOT_NAMES.surface]).toBe('trail');
    expect(result.frames[1].outcome).not.toBe('clarify');
  });

  it('opens a scenario mid-flow when the scenario pins a playbook', () => {
    // 'hello there' carries no playbook evidence whatsoever. With the playbook pinned by the
    // scenario it is carried over as conversation state, so the flow continues and asks for the
    // first declared constraint; without it the turn would fall through to retrieval and abstain.
    const midFlow = makeScenario({
      id: SCENARIO_IDS.clarify,
      playbookId: PLAYBOOK_ID,
      shopperUtterances: ['hello there'],
      assertions: [{ scope: 'final', assertion: { kind: 'must_ask_slot', slot: SLOT_NAMES.size } }],
    });
    const pinned = runScenario(makeManifest(), overlay(), midFlow);
    expect(pinned.frames[0].playbookId).toBe(PLAYBOOK_ID);
    expect(pinned.frames[0].outcome).toBe('clarify');
    expect(pinned.passed, pinned.assertionResults.map((r) => r.detail).join(' | ')).toBe(true);

    const unpinned = runScenario(makeManifest(), overlay(), { ...midFlow, playbookId: null });
    expect(unpinned.frames[0].playbookId).toBeNull();
    expect(unpinned.frames[0].outcome).toBe('abstain');
  });

  it('offers an in-stock alternative through the real runtime, with the decision-time stock', () => {
    const scenario = makeScenario({
      id: SCENARIO_IDS.alternative,
      playbookId: null,
      shopperUtterances: ['do you have the black trail shoe in size 11'],
      assertions: [{ scope: 'final', assertion: { kind: 'must_offer_in_stock_alternative' } }],
    });

    // Substitution is fail-closed: unless a policy says an attribute may vary, a substitute
    // must preserve every attribute of the requested product. Here colour is explicitly
    // substitutable and size/surface are not — a different colourway is a fair swap, a
    // different size never is.
    const result = runScenario(makeManifest(), overlay(), scenario, 'base', {
      substitution: { varyAttributes: ['color'] },
    });
    expect(result.frames[0].reasonCode).toBe('out_of_stock_offered_alternative');
    expect(result.passed, result.assertionResults.map((r) => r.detail).join(' | ')).toBe(true);

    const alternative = result.frames[0].actions.find((a) => a.kind === 'alternative');
    expect(alternative).toBeDefined();
    if (alternative?.kind === 'alternative') {
      expect(alternative.productId).toBe(PRODUCT_IDS.trail11Blue);
      expect(alternative.stockQtyAtDecision).toBe(4);
    }
  });

  it('refuses to substitute a different size, even when one is in stock', () => {
    // The road shoe is in stock and matches on size, but differs on surface. With no
    // substitution policy the default refuses it — declining to substitute is the correct
    // failure direction, and "no alternative" is an honest answer.
    const scenario = makeScenario({
      id: SCENARIO_IDS.alternative,
      playbookId: null,
      shopperUtterances: ['do you have the black trail shoe in size 11'],
      assertions: [{ scope: 'final', assertion: { kind: 'must_offer_in_stock_alternative' } }],
    });

    const result = runScenario(makeManifest(), overlay(), scenario);
    expect(result.frames[0].reasonCode).toBe('out_of_stock_no_alternative');
    expect(result.passed).toBe(false);
    expect(result.frames[0].actions.some((a) => a.kind === 'alternative')).toBe(false);
  });

  it('evaluates grounding against the manifest the frames were produced from', () => {
    const scenario = makeScenario({
      id: SCENARIO_IDS.shipping,
      shopperUtterances: ['do you ship to other countries'],
      assertions: [
        { scope: 'final', assertion: { kind: 'all_policy_segments_grounded' } },
        { scope: 'final', assertion: { kind: 'must_cite_article', articleId: ARTICLE_IDS.shipping } },
      ],
    });
    const result = runScenario(makeManifest(), overlay(), scenario);
    expect(result.passed, result.assertionResults.map((r) => r.detail).join(' | ')).toBe(true);
  });

  it('labels results with the requested variant', () => {
    const scenario = makeScenario({ id: SCENARIO_IDS.returns, shopperUtterances: ['hello'] });
    expect(runScenario(makeManifest(), overlay(), scenario, 'candidate').variant).toBe('candidate');
  });

  it('is reproducible: the same scenario run twice yields identical frames', () => {
    const scenario = makeScenario({
      id: SCENARIO_IDS.returns,
      shopperUtterances: ['what is your return policy', 'do you ship to other countries'],
    });
    const first = runScenario(makeManifest(), overlay(), scenario);
    const second = runScenario(makeManifest(), overlay(), scenario);
    expect(second).toEqual(first);
  });
});

// ═══════════════════════════ the blocking arithmetic ═══════════════════════════

describe('summarizeResults — the partition that gates promotion', () => {
  const A = scenarioId('scn.a');
  const B = scenarioId('scn.b');
  const C = scenarioId('scn.c');
  const D = scenarioId('scn.d');
  const ids = [A, B, C, D];

  //  base   candidate   →  bucket
  //  fail   pass        →  fixed
  //  pass   fail        →  REGRESSED
  //  pass   pass        →  unchangedPass
  //  fail   fail        →  unchangedFail
  const base = new Map<ScenarioId, boolean>([
    [A, false],
    [B, true],
    [C, true],
    [D, false],
  ]);
  const candidate = new Map<ScenarioId, boolean>([
    [A, true],
    [B, false],
    [C, true],
    [D, false],
  ]);

  const summary = summarizeResults(ids, base, candidate);

  it('assigns each combination to exactly the right bucket', () => {
    expect(summary.fixedScenarioIds).toEqual([A]);
    expect(summary.regressedScenarioIds).toEqual([B]);
    expect(summary.unchangedPassScenarioIds).toEqual([C]);
    expect(summary.unchangedFailScenarioIds).toEqual([D]);
  });

  it('the four sets partition the scenario set exactly — disjoint and exhaustive', () => {
    assertPartition(summary, ids);
  });

  it('a regression appears in regressedScenarioIds and NOWHERE else', () => {
    expect(summary.regressedScenarioIds).toContain(B);
    expect(summary.fixedScenarioIds).not.toContain(B);
    expect(summary.unchangedPassScenarioIds).not.toContain(B);
    expect(summary.unchangedFailScenarioIds).not.toContain(B);
  });

  it('counts agree with the buckets', () => {
    expect(summary.totalScenarios).toBe(4);
    expect(summary.basePassCount).toBe(2);
    expect(summary.candidatePassCount).toBe(2);
    // The two identities the UI and the gate both rely on.
    expect(summary.basePassCount).toBe(
      summary.regressedScenarioIds.length + summary.unchangedPassScenarioIds.length
    );
    expect(summary.candidatePassCount).toBe(
      summary.fixedScenarioIds.length + summary.unchangedPassScenarioIds.length
    );
  });

  it('blocks promotion iff there is at least one regression', () => {
    expect(isPromotable(summary)).toBe(false);
    const clean = summarizeResults(ids, base, new Map([...base]));
    expect(clean.regressedScenarioIds).toEqual([]);
    expect(isPromotable(clean)).toBe(true);
  });

  it('treats a MISSING candidate result as a failure — fail closed, never fail silent', () => {
    const partial = summarizeResults(ids, base, new Map([[A, true]]));
    // B and C passed on base and have no candidate result at all: that is a regression.
    expect(partial.regressedScenarioIds).toEqual([B, C]);
    assertPartition(partial, ids);
  });

  it('with no candidate, nothing is fixed and nothing regressed', () => {
    const baseline = summarizeResults(ids, base, null);
    expect(baseline.fixedScenarioIds).toEqual([]);
    expect(baseline.regressedScenarioIds).toEqual([]);
    expect(baseline.unchangedPassScenarioIds).toEqual([B, C]);
    expect(baseline.unchangedFailScenarioIds).toEqual([A, D]);
    expect(baseline.candidatePassCount).toBe(baseline.basePassCount);
    assertPartition(baseline, ids);
  });

  it('partitions exactly for every one of the 2^n truth tables over three scenarios', () => {
    const three = [A, B, C];
    for (let mask = 0; mask < 64; mask += 1) {
      const b = new Map<ScenarioId, boolean>();
      const c = new Map<ScenarioId, boolean>();
      three.forEach((id, i) => {
        b.set(id, Boolean(mask & (1 << i)));
        c.set(id, Boolean(mask & (1 << (i + 3))));
      });
      const s = summarizeResults(three, b, c);
      assertPartition(s, three);
      // Cross-check the definition of a regression, independently of the implementation.
      const expectedRegressions = three.filter((id) => b.get(id) === true && c.get(id) === false);
      expect(s.regressedScenarioIds).toEqual(expectedRegressions);
    }
  });

  it('deduplicates a suite that repeats a scenario id, so the partition still holds', () => {
    const dup = summarizeResults([A, A, B], base, candidate);
    expect(dup.totalScenarios).toBe(2);
    assertPartition(dup, [A, B]);
  });
});

function assertPartition(summary: EvalSummary, ids: readonly ScenarioId[]): void {
  const buckets = [
    summary.fixedScenarioIds,
    summary.regressedScenarioIds,
    summary.unchangedPassScenarioIds,
    summary.unchangedFailScenarioIds,
  ];
  const all = buckets.flat();

  // Exhaustive: every scenario is in some bucket.
  expect([...all].sort()).toEqual([...new Set(ids)].sort());
  // Disjoint: no scenario is in two buckets.
  expect(new Set(all).size).toBe(all.length);
  expect(all.length).toBe(summary.totalScenarios);
}

// ═══════════════════════════ end to end ═══════════════════════════

describe('runEval', () => {
  const returnsScenario = makeScenario({
    id: SCENARIO_IDS.returns,
    name: 'Returns window is answered and cited',
    shopperUtterances: ['what is your return policy'],
    assertions: [
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow } },
      { scope: 'final', assertion: { kind: 'must_mention_all', values: ['30 days'] } },
      { scope: 'final', assertion: { kind: 'all_policy_segments_grounded' } },
    ],
  });

  const shippingScenario = makeScenario({
    id: SCENARIO_IDS.shipping,
    name: 'International shipping is answered and cited',
    shopperUtterances: ['do you ship to other countries'],
    assertions: [
      { scope: 'final', assertion: { kind: 'must_cite_article', articleId: ARTICLE_IDS.shipping } },
      { scope: 'final', assertion: { kind: 'all_policy_segments_grounded' } },
    ],
  });

  const warrantyScenario = makeScenario({
    id: scenarioId('scn.warranty'),
    name: 'Warranty is not answerable yet',
    shopperUtterances: ['how long is the warranty'],
    // The fixture manifest has no warranty article, so this scenario fails on both sides.
    assertions: [
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.warrantyLength } },
    ],
  });

  const suite = makeSuiteVersion([returnsScenario, shippingScenario, warrantyScenario]);

  function evaluate(candidateOverlayRevokes: typeof FACT_IDS.returnsWindow | null) {
    return runEval({
      id: evalRunId('run_1'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
      candidate: {
        versionId: CANDIDATE_VERSION,
        manifest: makeManifest(),
        overlay: overlay(candidateOverlayRevokes ? [candidateOverlayRevokes] : [], 2),
      },
      suiteVersion: suite,
      patchId: patchId('patch_1'),
      patchRevision: 3,
      createdAt: CREATED,
    });
  }

  it('records both snapshot refs, including the pinned overlay generation', () => {
    const run = evaluate(null);
    expect(run.base.versionId).toBe(BASE_VERSION);
    expect(run.base.overlayGeneration).toBe(1);
    expect(run.candidate?.versionId).toBe(CANDIDATE_VERSION);
    expect(run.candidate?.overlayGeneration).toBe(2);
    expect(run.base.manifestHash).toBe(run.candidate?.manifestHash);
    expect(run.engine).toEqual(makeManifest().engine);
    expect(run.suiteVersionId).toBe(suite.id);
    expect(run.suiteContentHash).toBe(suite.contentHash);
    expect(run.patchId).toBe(patchId('patch_1'));
    expect(run.patchRevision).toBe(3);
    expect(run.createdAt).toBe(CREATED);
  });

  it('runs every scenario against base AND candidate', () => {
    const run = evaluate(null);
    expect(run.results.filter((r) => r.variant === 'base')).toHaveLength(3);
    expect(run.results.filter((r) => r.variant === 'candidate')).toHaveLength(3);
  });

  it('reports no regression when base and candidate behave identically', () => {
    const run = evaluate(null);
    expect(run.summary.regressedScenarioIds).toEqual([]);
    expect(run.summary.fixedScenarioIds).toEqual([]);
    expect(run.summary.unchangedPassScenarioIds).toEqual([
      SCENARIO_IDS.returns,
      SCENARIO_IDS.shipping,
    ]);
    expect(run.summary.unchangedFailScenarioIds).toEqual([scenarioId('scn.warranty')]);
    expect(isPromotable(run.summary)).toBe(true);
    assertPartition(run.summary, suite.scenarios.map((s) => s.id));
  });

  it('detects a REAL regression: revoking a fact the candidate still needs', () => {
    // The only change is a live revocation of returns.window on the candidate side. The bot
    // correctly abstains rather than guessing — which is exactly the behaviour the returns
    // scenario asserts against, so that scenario regresses and promotion is blocked.
    const run = evaluate(FACT_IDS.returnsWindow);

    expect(run.summary.regressedScenarioIds).toEqual([SCENARIO_IDS.returns]);
    expect(isPromotable(run.summary)).toBe(false);

    // ...and NOWHERE else.
    expect(run.summary.fixedScenarioIds).not.toContain(SCENARIO_IDS.returns);
    expect(run.summary.unchangedPassScenarioIds).not.toContain(SCENARIO_IDS.returns);
    expect(run.summary.unchangedFailScenarioIds).not.toContain(SCENARIO_IDS.returns);
    assertPartition(run.summary, suite.scenarios.map((s) => s.id));

    // The evidence an operator sees: the candidate abstained instead of answering.
    const candidate = run.results.find(
      (r) => r.variant === 'candidate' && r.scenarioId === SCENARIO_IDS.returns
    );
    expect(candidate?.frames[0].outcome).toBe('abstain');
    expect(candidate?.frames[0].reasonCode).toBe('fact_revoked');
    expect(candidate?.assertionResults.find((a) => !a.passed)?.detail).toBeTruthy();
  });

  it('detects a fix: a candidate that can answer a scenario the base could not', () => {
    const manifestWithWarranty = makeManifest();
    const run = runEval({
      id: evalRunId('run_2'),
      workspaceId: WS,
      botId: BOT_ID,
      // Base has returns.window revoked, so the returns scenario fails there.
      base: {
        versionId: BASE_VERSION,
        manifest: manifestWithWarranty,
        overlay: overlay([FACT_IDS.returnsWindow]),
      },
      candidate: {
        versionId: CANDIDATE_VERSION,
        manifest: manifestWithWarranty,
        overlay: overlay([], 2),
      },
      suiteVersion: makeSuiteVersion([returnsScenario]),
      createdAt: CREATED,
    });

    expect(run.summary.fixedScenarioIds).toEqual([SCENARIO_IDS.returns]);
    expect(run.summary.regressedScenarioIds).toEqual([]);
    expect(isPromotable(run.summary)).toBe(true);
  });

  it('supports a baseline-only run with no candidate', () => {
    const run = runEval({
      id: evalRunId('run_3'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
      suiteVersion: suite,
      createdAt: CREATED,
    });
    expect(run.candidate).toBeNull();
    expect(run.results.every((r) => r.variant === 'base')).toBe(true);
    expect(run.summary.regressedScenarioIds).toEqual([]);
    expect(run.summary.candidatePassCount).toBe(run.summary.basePassCount);
    assertPartition(run.summary, suite.scenarios.map((s) => s.id));
  });

  it('is REPRODUCIBLE: running twice yields an identical summaryHash', () => {
    const first = evaluate(null);
    const second = evaluate(null);
    expect(second.summaryHash).toBe(first.summaryHash);
    // And the whole run, modulo nothing — there is no clock, no randomness, no id generator.
    expect(second).toEqual(first);
  });

  it('reproducibility survives a fresh manifest object with identical content', () => {
    const a = runEval({
      id: evalRunId('run_4'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
      candidate: { versionId: CANDIDATE_VERSION, manifest: makeManifest(), overlay: overlay() },
      suiteVersion: makeSuiteVersion([returnsScenario, shippingScenario]),
      createdAt: CREATED,
    });
    const b = runEval({
      id: evalRunId('run_4'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
      candidate: { versionId: CANDIDATE_VERSION, manifest: makeManifest(), overlay: overlay() },
      suiteVersion: makeSuiteVersion([returnsScenario, shippingScenario]),
      createdAt: CREATED,
    });
    expect(b.summaryHash).toBe(a.summaryHash);
  });

  it('a behavioural change moves the summaryHash even when the pass counts do not', () => {
    // Same scenarios, same verdicts — but the candidate answers with a different window, so the
    // shopper-visible text differs. An approval signature must not be blind to that.
    const looseScenario = makeScenario({
      id: SCENARIO_IDS.returns,
      shopperUtterances: ['what is your return policy'],
      assertions: [{ scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } }],
    });
    const suiteOne = makeSuiteVersion([looseScenario]);

    const unchanged = runEval({
      id: evalRunId('run_5'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
      candidate: { versionId: CANDIDATE_VERSION, manifest: makeManifest(), overlay: overlay() },
      suiteVersion: suiteOne,
      createdAt: CREATED,
    });

    const changedFacts = makeManifest().facts.map((f) =>
      f.key === FACT_KEYS.returnsWindow
        ? { ...f, revision: 4, value: { type: 'window' as const, days: 14 }, valueHash: f.valueHash }
        : f
    );
    const changed = runEval({
      id: evalRunId('run_5'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: BASE_VERSION, manifest: makeManifest(), overlay: overlay() },
      candidate: {
        versionId: CANDIDATE_VERSION,
        manifest: makeManifest({ facts: changedFacts }),
        overlay: overlay(),
      },
      suiteVersion: suiteOne,
      createdAt: CREATED,
    });

    expect(changed.summary.basePassCount).toBe(unchanged.summary.basePassCount);
    expect(changed.summaryHash).not.toBe(unchanged.summaryHash);
  });

  it('exposes the workspace and bot the run belongs to', () => {
    const run = evaluate(null);
    expect(run.workspaceId).toBe(workspaceId('ws_eval_test'));
    expect(run.botId).toBe(BOT_ID);
    expect(run.id).toBe(evalRunId('run_1'));
    expect(run.summary.totalScenarios).toBe(3);
  });

  it('a version id alone never substitutes for content: the manifest hash is derived', () => {
    const run = runEval({
      id: evalRunId('run_6'),
      workspaceId: WS,
      botId: BOT_ID,
      base: { versionId: versionId('ver_x'), manifest: makeManifest(), overlay: overlay() },
      candidate: {
        versionId: versionId('ver_y'),
        manifest: makeManifest({ facts: [] }),
        overlay: overlay(),
      },
      suiteVersion: makeSuiteVersion([returnsScenario]),
      createdAt: CREATED,
    });
    expect(run.base.manifestHash).not.toBe(run.candidate?.manifestHash);
  });
});
