/**
 * THE END-TO-END PROOF.
 *
 * Every other test exercises one layer. This one executes the entire product claim against
 * the real runtime, the real store and the real seed, mocked at no boundary:
 *
 *   a shopper asks something the bot cannot answer
 *     → the RUNTIME records the coverage failure (not a guess about a transcript)
 *     → clustering groups it with every other phrasing of the same question
 *     → a patch is drafted carrying EVIDENCE ONLY — no answer
 *     → the merchant authorizes a fact with provenance
 *     → an immutable candidate version is compiled
 *     → the frozen suite runs base vs candidate and reports no regression
 *     → approval signs the exact revision, content, candidate and eval run
 *     → promotion succeeds under a compare-and-swap on the deployment generation
 *     → a NEW conversation now gets a grounded answer citing the authorized fact
 *     → rollback returns the previous behaviour, and nothing is deleted
 *
 * If this test is mocked anywhere, the product's central claim is unproven.
 */

import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';

import { DEFAULT_GAP_ANALYSIS_CONFIG, runAnalysis } from '@/core/gaps';
import { canonicalHash } from '@/core/hash';
import {
  IdFactory,
  bps,
  conversationId as makeConversationId,
  evalRunId as makeEvalRunId,
  suiteVersionId as makeSuiteVersionId,
  idempotencyKey as makeIdempotencyKey,
  iso,
  versionId as makeVersionId,
} from '@/core/ids';
import {
  compileCandidate,
  draftPatchFromCluster,
  materializeFacts,
  provideFact,
} from '@/core/patches';
import { runEval } from '@/core/evals';
import { runTurn } from '@/core/runtime';
import { ACTOR_IDS, buildSeed, type Seed } from '@/core/seed';
import { MemoryWorkspaceStore } from '@/store/memory';
import { bootstrapWorkspace } from '@/core/bootstrap';
import { deriveConversationState } from '@/store/semantics';
import type {
  AuthoritativeProvenance,
  BrainVersion,
  FactKey,
  FactValue,
  PatchApproval,
  PolicyFact,
} from '@/core/types';

const ASK_INTERNATIONAL = 'do you ship to canada?';

let agencyAdminActor: import('@/core/types').Actor;
let clientAdminActor: import('@/core/types').Actor;

let seed: Seed;
let store: MemoryWorkspaceStore;
let ids: IdFactory;
let clockMs = Date.UTC(2026, 6, 30, 12, 0, 0);
const now = () => clockMs++;
const at = () => iso(new Date(clockMs).toISOString());

async function ask(text: string, opts: { fresh: boolean } = { fresh: true }) {
  const deployment = await store.getDeployment();
  const conversation = {
    id: makeConversationId(ids.next('conv')),
    workspaceId: seed.workspace.id,
    botId: seed.bot.id,
    externalId: `story-${ids.next('x')}`,
    source: 'demo_playground' as const,
    dataOrigin: 'live' as const,
    assignedVersionId: deployment.primaryVersionId,
    startedAt: at(),
    endedAt: null,
  };
  const started = await store.startConversation(conversation);
  expect(started.ok).toBe(true);

  const result = await store.recordChatTurn({
    conversationId: conversation.id,
    shopperText: text,
    idempotencyKey: makeIdempotencyKey(`story-${ids.next('idem')}`),
  });
  if (!result.ok) throw new Error(`chat failed: ${result.message}`);
  return result.value;
}

beforeAll(async () => {
  seed = buildSeed();
  agencyAdminActor = seed.actors.find((a) => a.id === ACTOR_IDS.agencyAdmin)!;
  clientAdminActor = seed.actors.find((a) => a.id === ACTOR_IDS.clientAdmin)!;
  ids = new IdFactory(now);
  store = new MemoryWorkspaceStore({
    context: { workspaceId: seed.workspace.id, botId: seed.bot.id, actor: agencyAdminActor },
    seed: { workspace: seed.workspace, bot: seed.bot, primaryVersion: seed.version },
    clock: now,
    ids,
  });
  await bootstrapWorkspace(store, { seed });
}, 60_000);

describe('the whole product, executed', () => {
  it('1. the bot genuinely cannot answer international shipping — and says so rather than guessing', async () => {
    const { botRun, gap } = await ask(ASK_INTERNATIONAL);

    expect(botRun.frame.outcome).toBe('abstain');
    // WHY matters as much as what: abstaining for an unintended reason would be a different
    // product. No merchant fact authorizes an international answer, and that is the reason.
    // The seed routes international questions through an OBJECTION that requires an
    // unauthorized fact. That is deliberate: relying on a retrieval threshold alone let
    // paraphrases beat it and get answered from the returns or domestic-shipping article,
    // which was grounded but wrong. Routing makes the abstention phrasing-robust.
    expect(botRun.frame.reasonCode).toBe('objection_requires_fact');
    expect(gap).not.toBeNull();

    // It must not have quietly answered from some other article that merely shares vocabulary.
    expect(botRun.frame.renderedText.toLowerCase()).not.toMatch(/we ship to|free exchange|30 days/);
    // And it must not have invented a country list.
    expect(botRun.frame.renderedText).not.toMatch(/Canada/i);
  });

  it('2. every phrasing of the question lands in one cluster, from real runtime failures', async () => {
    const gaps = await store.listGapEvents();
    expect(gaps.length).toBeGreaterThan(5);

    const { clusters } = runAnalysis(
      gaps,
      DEFAULT_GAP_ANALYSIS_CONFIG,
      ids,
      () => clockMs,
    );
    const largest = [...clusters].sort((a, b) => b.memberGapIds.length - a.memberGapIds.length)[0];

    expect(largest.memberGapIds.length).toBeGreaterThanOrEqual(8);
    expect(largest.suggestedFactKeys.length).toBeGreaterThan(0);

    // The cluster suggests which QUESTION needs answering. It must never propose the answer.
    const serialized = JSON.stringify(largest);
    expect(serialized).not.toMatch(/"included"|"amountCents"|"days":/);
  });

  it('3-9. authorize, compile, test, approve, promote — then the bot answers, and rollback undoes it', async () => {
    const gaps = await store.listGapEvents();
    const analysis = runAnalysis(gaps, DEFAULT_GAP_ANALYSIS_CONFIG, ids, () => clockMs);
    const cluster = [...analysis.clusters].sort(
      (a, b) => b.memberGapIds.length - a.memberGapIds.length
    )[0];
    const deployment = await store.getDeployment();
    const baseVersion = (await store.getVersion(deployment.primaryVersionId))!;

    // ── 3. the draft carries evidence, and NO answer ──────────────────────────
    let patch = draftPatchFromCluster(
      cluster,
      gaps.filter((g) => cluster.memberGapIds.includes(g.id)),
      baseVersion.manifest.templates,
      {
        botId: seed.bot.id,
        baseVersionId: baseVersion.id,
        observedGeneration: deployment.generation,
        actor: agencyAdminActor,
      },
      () => clockMs,
      ids
    );
    expect(patch.evidence.length).toBeGreaterThan(0);
    expect(patch.factInputs.every((f) => f.status === 'unknown')).toBe(true);

    const created = await store.createPatch(patch);
    expect(created.ok).toBe(true);

    // ── 4. the merchant authorizes the answer, with provenance ────────────────
    const provenance: AuthoritativeProvenance = {
      kind: 'merchant_attestation',
      attestedBy: ACTOR_IDS.clientAdmin,
      attestedAt: at(),
      note: 'Confirmed with our 3PL: we ship to Canada and the UK at a flat rate.',
    };
    const template = baseVersion.manifest.templates.find(
      (t) => t.id === patch.proposedArticle.templateId
    )!;

    for (const input of patch.factInputs) {
      const value: FactValue = input.key.includes('fee')
        ? { type: 'fee', amountCents: 1800, currency: 'USD' }
        : { type: 'countries', included: ['Canada', 'the United Kingdom'], excluded: [] };
      const slotAccepts = template.factSlots.find(
        (s) => patch.proposedArticle.factBindings[s.slot] === input.key
      );
      if (slotAccepts && !slotAccepts.accepts.includes(value.type)) continue;
      const applied = provideFact(patch, input.key as FactKey, value, provenance, template);
      if (applied.ok) patch = applied.value;
    }
    expect(patch.factInputs.some((f) => f.status === 'provided')).toBe(true);

    const facts: PolicyFact[] = materializeFacts(
      patch,
      ids,
      () => clockMs,
      clientAdminActor,
      await store.listFacts()
    );
    for (const fact of facts) {
      const inserted = await store.insertFactRevision(fact);
      expect(inserted.ok, `insert ${fact.key}: ${inserted.ok ? '' : inserted.message}`).toBe(true);
    }

    const saved = await store.updatePatch({
      patchId: patch.id,
      expectedRevision: (await store.getPatch(patch.id))!.revision,
      mutate: () => patch,
    });
    expect(saved.ok).toBe(true);
    patch = saved.ok ? saved.value : patch;

    // ── 5. compile an immutable candidate ─────────────────────────────────────
    const compiled = compileCandidate({
      basePatch: patch,
      baseVersion,
      facts: await store.listFacts(),
      products: baseVersion.manifest.products,
      overlay: await store.getOverlay(),
      ids,
      clock: () => clockMs,
      actor: agencyAdminActor,
    });
    expect(compiled.ok, compiled.ok ? '' : compiled.errors.join('; ')).toBe(true);
    const candidate = compiled.version as BrainVersion;
    expect(candidate.manifestHash).toBe(canonicalHash(candidate.manifest));
    expect(candidate.parentVersionId).toBe(baseVersion.id);

    const insertedVersion = await store.insertVersion(candidate);
    expect(insertedVersion.ok).toBe(true);

    // ── 6. the frozen suite runs base vs candidate, and nothing regresses ─────
    const current0 = (await store.getPatch(patch.id))!;
    const suiteVersion = (await store.getSuiteVersion(seed.suiteVersion.id))!;
    const overlay = await store.getOverlay();
    let run = runEval({
      id: makeEvalRunId(ids.next('evr')),
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      base: {
        versionId: baseVersion.id,
        manifest: baseVersion.manifest,
        manifestHash: baseVersion.manifestHash,
        overlay,
      },
      candidate: {
        versionId: candidate.id,
        manifest: candidate.manifest,
        manifestHash: candidate.manifestHash,
        overlay,
      },
      suiteVersion,
      patchId: patch.id,
      patchRevision: current0.revision,
      createdAt: at(),
    });
    // ★ THE MOST INTERESTING RESULT IN THIS TEST.
    //
    // Two scenarios "regress": the ones asserting the bot ABSTAINS on international
    // shipping. They were correct for v1 — there was no authorized answer. Now that the
    // merchant has attested one, the bot answers, and the gate blocks the very fix it was
    // built to validate.
    //
    // That is not a bug in the gate. It is the gate correctly refusing to let a change
    // silently invalidate a stated expectation. The resolution is not to weaken the gate
    // or special-case the patch: it is that AUTHORIZING AN ANSWER MUST EXPLICITLY RETIRE
    // THE SCENARIOS THAT ENCODED NOT HAVING ONE, as a reviewable part of the same change.
    const expectedRegressions = run.summary.regressedScenarioIds;
    expect(expectedRegressions.length).toBe(2);
    for (const id of expectedRegressions) {
      const candidateResult = run.results.find((r) => r.scenarioId === id && r.variant === 'candidate')!;
      // Each one regressed for exactly one reason: it now answers, from the new article.
      expect(candidateResult.frames.at(-1)!.reasonCode).toBe('answered_from_article');
      expect(candidateResult.frames.at(-1)!.renderedText).toMatch(/Canada/);
    }

    // So the patch publishes a NEW IMMUTABLE SUITE VERSION in which those two scenarios
    // assert the grounded answer instead of the abstention. The old suite version is not
    // edited — it stays exactly as it was, which is what makes "the suite was frozen when
    // we ran it" a checkable statement rather than a promise.
    const updatedScenarios = suiteVersion.scenarios.map((sc) =>
      expectedRegressions.includes(sc.id)
        ? {
            ...sc,
            name: `${sc.name} (answered from the authorized fact)`,
            assertions: [
              { scope: 'final' as const, assertion: { kind: 'must_have_outcome' as const, outcome: 'respond' as const } },
              { scope: 'final' as const, assertion: { kind: 'must_cite_fact' as const, factKey: 'shipping.international.regions' as FactKey } },
              { scope: 'final' as const, assertion: { kind: 'all_policy_segments_grounded' as const } },
              { scope: 'final' as const, assertion: { kind: 'must_not_contain' as const, values: ['duties', 'worldwide'] } },
            ],
          }
        : sc
    );
    const nextSuiteScenarios = updatedScenarios;
    const nextSuiteVersion = {
      id: makeSuiteVersionId(ids.next('sver')),
      suiteId: suiteVersion.suiteId,
      workspaceId: seed.workspace.id,
      revision: suiteVersion.revision + 1,
      scenarios: nextSuiteScenarios,
      contentHash: canonicalHash(nextSuiteScenarios),
      createdAt: at(),
    };
    const published = await store.publishSuiteVersion(nextSuiteVersion);
    expect(published.ok, published.ok ? '' : published.message).toBe(true);

    // The previous suite version is untouched and still readable.
    const original = await store.getSuiteVersion(suiteVersion.id);
    expect(original!.contentHash).toBe(suiteVersion.contentHash);

    // ── 6b. re-run against the updated suite: now nothing regresses ───────────
    run = runEval({
      id: makeEvalRunId(ids.next('evr')),
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      base: {
        versionId: baseVersion.id,
        manifest: baseVersion.manifest,
        manifestHash: baseVersion.manifestHash,
        overlay,
      },
      candidate: {
        versionId: candidate.id,
        manifest: candidate.manifest,
        manifestHash: candidate.manifestHash,
        overlay,
      },
      suiteVersion: nextSuiteVersion,
      patchId: patch.id,
      patchRevision: current0.revision,
      createdAt: at(),
    });
    expect(run.summary.regressedScenarioIds).toEqual([]);
    expect(run.summary.fixedScenarioIds.length).toBeGreaterThan(0);

    const storedRun = await store.insertEvalRun(run);
    expect(storedRun.ok, storedRun.ok ? '' : storedRun.message).toBe(true);

    // ── 7. approval signs the exact revision, content, candidate and eval run ──
    const current = (await store.getPatch(patch.id))!;
    const approval: PatchApproval = {
      id: ids.next('apr'),
      workspaceId: seed.workspace.id,
      patchId: patch.id,
      patchRevision: current.revision,
      behaviorHash: current.behaviorHash,
      candidateVersionId: candidate.id,
      candidateManifestHash: candidate.manifestHash,
      evalRunId: run.id,
      evalSummaryHash: run.summaryHash,
      decision: 'approved',
      actor: ACTOR_IDS.clientAdmin,
      comment: 'Rate confirmed with the 3PL.',
      createdAt: at(),
    };
    expect((await store.putApproval(approval)).ok).toBe(true);

    // ── 8. promotion, under a compare-and-swap on the generation ──────────────
    const before = await store.getDeployment();
    const promoted = await store.promoteCandidate({
      candidateVersionId: candidate.id,
      expectedGeneration: before.generation,
      idempotencyKey: makeIdempotencyKey('story-promote'),
      patchId: patch.id,
      evalRunId: run.id,
    });
    expect(
      promoted.ok,
      promoted.ok
        ? ''
        : `${promoted.message} :: ${JSON.stringify((promoted.detail as { checks?: unknown })?.checks)}`
    ).toBe(true);

    const afterPromotion = await store.getDeployment();
    expect(afterPromotion.primaryVersionId).toBe(candidate.id);
    expect(afterPromotion.generation).toBe(before.generation + 1);

    // A STALE promotion must now lose, changing nothing. This is the race the design exists for.
    const stale = await store.promoteCandidate({
      candidateVersionId: candidate.id,
      expectedGeneration: before.generation,
      idempotencyKey: makeIdempotencyKey('story-promote-stale'),
      patchId: patch.id,
      evalRunId: run.id,
    });
    expect(stale.ok).toBe(false);
    expect((await store.getDeployment()).generation).toBe(afterPromotion.generation);

    // ── 9. a NEW conversation now gets a grounded answer ──────────────────────
    const fixed = await ask(ASK_INTERNATIONAL);
    expect(fixed.botRun.frame.outcome).toBe('respond');
    expect(fixed.gap).toBeNull();
    expect(fixed.botRun.frame.renderedText).toMatch(/Canada/);

    // Grounded, not merely worded well: the country list came from the authorized fact.
    const citations = fixed.botRun.frame.segments
      .filter((s) => s.source.kind === 'fact')
      .map((s) => (s.source as { citation: { key: string } }).citation.key);
    expect(citations.length).toBeGreaterThan(0);
    expect(
      fixed.botRun.frame.renderedText,
      'renderedText must be exactly the concatenation of its provenance-bearing segments'
    ).toBe(fixed.botRun.frame.segments.map((s) => s.text).join(''));

    // ── 10. rollback restores the previous behaviour, and deletes nothing ─────
    const beforeRollback = await store.getDeployment();
    const rolled = await store.rollbackTo({
      targetVersionId: baseVersion.id,
      expectedGeneration: beforeRollback.generation,
      idempotencyKey: makeIdempotencyKey('story-rollback'),
    });
    expect(rolled.ok, rolled.ok ? '' : rolled.message).toBe(true);

    const afterRollback = await store.getDeployment();
    expect(afterRollback.primaryVersionId).toBe(baseVersion.id);
    expect(afterRollback.generation).toBe(beforeRollback.generation + 1);

    // Rollback is a NEW FORWARD TRANSITION — history is never rewritten.
    expect(await store.getVersion(candidate.id)).not.toBeNull();
    const transitions = await store.listTransitions();
    expect(transitions.at(-1)!.command).toBe('rollback');
    expect(transitions.filter((t) => t.command === 'promote').length).toBe(1);

    // And the bot abstains again, because the authorized answer is no longer deployed.
    const regressed = await ask(ASK_INTERNATIONAL);
    expect(regressed.botRun.frame.outcome).toBe('abstain');
    expect(regressed.gap).not.toBeNull();
  }, 60_000);
});
