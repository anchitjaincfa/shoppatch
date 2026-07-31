/**
 * THE WIRING PROOF.
 *
 * tests/story.test.ts proves the DOMAIN is correct end to end: it drives core and the store
 * directly. It says so itself, and it is right to — but that left the layer between the
 * domain and the screen, the one every user action actually travels through, executed by
 * nothing. A review found a real bug living precisely there: the provider handed the eval
 * runner the BASE search index, so a candidate was graded against the base corpus and the
 * gate reported "no regressions" for behaviour it had never run. The reason nothing caught
 * it is that the action bodies lived inside a React component, where the only way to invoke
 * one was to render the app.
 *
 * So the actions now live in `src/lib/workspace/controller.ts`, framework-free, and this
 * file drives the ENTIRE product loop through them — over a real `IndexedDbWorkspaceStore`
 * (fake-indexeddb, so real transactions, real compare-and-swaps, real replay), the real
 * runtime, the real compiler and the real seed. Mocked at no boundary.
 *
 *   bootstrap → chat until the runtime records a gap → analyse → draft → withdraw/provide
 *   facts → compile → evaluate → approve → promote → chat again (grounded) → roll back
 *   (abstains again)
 *
 * The two assertions worth naming:
 *  1. the eval run RETRIEVED CANDIDATE-ONLY CONTENT — the bug above, made unrepeatable;
 *  2. no action ever throws, whatever it is asked to do. A conflict is a value the UI
 *     renders, not an exception that unmounts the screen.
 */

import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';

import { IdFactory, iso } from '@/core/ids';
import { ACTOR_IDS, buildSeed, type Seed } from '@/core/seed';
import { IndexedDbWorkspaceStore } from '@/store/indexeddb';
import {
  createWorkspaceClock,
  createWorkspaceController,
  type WorkspaceController,
} from '@/lib/workspace/controller';
import type {
  Actor,
  ArticleId,
  AuthoritativeProvenance,
  BrainVersion,
  ClusterId,
  EvalRun,
  EvalRunId,
  FactKey,
  FactValue,
  GapCluster,
  OpResult,
  Patch,
  PatchId,
  VersionId,
} from '@/core/types';

const ASK_INTERNATIONAL = 'do you ship to canada?';

let seed: Seed;
let agencyAdmin: Actor;
let controller: WorkspaceController;

/** A controller over its own IndexedDB database, exactly as the provider builds one. */
function build(actor: Actor, databaseName: string): WorkspaceController {
  const clock = createWorkspaceClock();
  const ids = new IdFactory(clock.now);
  const store = new IndexedDbWorkspaceStore({
    context: { workspaceId: seed.workspace.id, botId: seed.bot.id, actor },
    seed: { workspace: seed.workspace, bot: seed.bot, primaryVersion: seed.version },
    clock: clock.now,
    ids,
    databaseName,
  });
  return createWorkspaceController({ store, seed, ids, clock });
}

/** Unwraps an OpResult, failing the test with the store's own message rather than `undefined`. */
function value<T>(result: OpResult<T>, what: string): T {
  if (!result.ok) {
    throw new Error(`${what} failed: ${result.code} — ${result.message}`);
  }
  return result.value;
}

function snapshot() {
  const latest = controller.latest();
  if (!latest) throw new Error('the controller has no snapshot');
  return latest.snapshot;
}

beforeAll(async () => {
  seed = buildSeed();
  agencyAdmin = seed.actors.find((a) => a.id === ACTOR_IDS.agencyAdmin)!;
  controller = build(agencyAdmin, 'wiring-loop');

  const started = await controller.initialize();
  if (!started.ok) throw new Error(`initialize failed: ${started.message}`);
  expect(started.seeded, 'the first initialize must seed an empty database').toBe(true);
}, 180_000);

describe('the whole loop, driven through WorkspaceActions', () => {
  // Carried between steps: each `it` is a stage of ONE run, in order, because that is what
  // the loop is. Splitting them into independent tests would mean re-seeding six times.
  let clusterId: ClusterId;
  let patchId: PatchId;
  let candidate: BrainVersion;
  let evalRun: EvalRun;
  let baseVersionId: VersionId;

  it('bootstraps a complete corpus from the real runtime, and says so honestly', () => {
    const data = snapshot();
    expect(data.conversations.length).toBe(seed.conversationScripts.length);
    expect(data.botRuns.length).toBe(
      seed.conversationScripts.reduce((n, s) => n + s.utterances.length, 0)
    );
    // Gaps are DECIDED by the runtime during replay, never authored by the seed.
    expect(data.gaps.length).toBeGreaterThan(5);
    expect(data.analysisRuns.length).toBeGreaterThan(0);
    expect(data.actor.id).toBe(agencyAdmin.id);
    baseVersionId = data.deployment.primaryVersionId;
  });

  it('re-initializing a complete workspace re-reads instead of re-seeding', async () => {
    const again = await controller.initialize();
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.seeded).toBe(false);
  });

  it('1. a shopper asks something the bot cannot answer, and a gap is recorded', async () => {
    const result = await controller.actions.sendChat({
      conversationId: null,
      text: ASK_INTERNATIONAL,
    });
    const chat = value(result, 'sendChat');

    expect(chat.frame.outcome).toBe('abstain');
    expect(chat.frame.reasonCode).toBe('objection_requires_fact');
    expect(chat.gapCreated).toBe(true);
    // It must not have quietly answered from an article that merely shares vocabulary.
    expect(chat.frame.renderedText).not.toMatch(/Canada/i);

    // The snapshot the surfaces read has already been refreshed by the action itself.
    const live = snapshot().conversations.filter((c) => c.dataOrigin === 'live');
    expect(live.length).toBe(1);
    expect(controller.select.conversationMessages(live[0].id).length).toBe(2);
  });

  it('2. analysis clusters the real failures into a new run', async () => {
    const before = snapshot().analysisRuns.length;
    const run = value(await controller.actions.runAnalysis(), 'runAnalysis');

    const data = snapshot();
    expect(data.analysisRuns.length).toBe(before + 1);
    expect(data.analysisRuns.some((r) => r.id === run.id)).toBe(true);

    const open = data.clusters.filter(
      (c) => c.analysisRunId === run.id && c.status !== 'dismissed'
    );
    const largest = [...open].sort((a, b) => b.memberGapIds.length - a.memberGapIds.length)[0];
    expect(largest.memberGapIds.length).toBeGreaterThanOrEqual(8);
    clusterId = largest.id;

    // A cluster names the QUESTION. It must never carry the answer.
    expect(JSON.stringify(largest)).not.toMatch(/"included"|"amountCents"|"days":/);
    expect(controller.select.gapsForCluster(clusterId).length).toBe(largest.memberGapIds.length);
  });

  it('3. the draft carries evidence and required fact KEYS only — no answer', async () => {
    const patch = value(await controller.actions.draftPatch(clusterId), 'draftPatch');
    patchId = patch.id;

    expect(patch.evidence.length).toBeGreaterThan(0);
    expect(patch.factInputs.length).toBeGreaterThan(0);
    expect(patch.factInputs.every((i) => i.status === 'unknown')).toBe(true);
    expect(patch.status).toBe('awaiting_facts');
    expect(snapshot().patches.some((p) => p.id === patchId)).toBe(true);
  });

  it('4. UNKNOWN is a reachable outcome — before an answer exists AND after one does', async () => {
    const key = current().factInputs[0].key;

    // (a) from unknown: opens a policy task and links it to the input.
    const opened = value(
      await controller.actions.markFactUnknown({ patchId, key }),
      'markFactUnknown (from unknown)'
    );
    const openedInput = opened.factInputs.find((i) => i.key === key)!;
    expect(openedInput.status).toBe('unknown');
    const taskId = openedInput.status === 'unknown' ? openedInput.policyTaskId : null;
    expect(taskId).not.toBeNull();
    expect(snapshot().policyTasks.some((t) => t.id === taskId && t.status === 'open')).toBe(true);

    // (b) the merchant then answers it.
    const provided = value(
      await controller.actions.provideFact({
        patchId,
        key,
        value: valueFor(key),
        provenance: attestation(),
      }),
      'provideFact'
    );
    expect(provided.factInputs.find((i) => i.key === key)!.status).toBe('provided');

    // ★ answering the question CLOSES it. Nothing used to, so a merchant who came back and
    //   authorized the value still saw the task sitting open — which reads as the product
    //   not noticing they did the thing it asked for.
    expect(
      snapshot().policyTasks.find((t) => t.id === taskId)!.status,
      'authorizing a value must answer the task it was raised for'
    ).toBe('answered');

    // (c) ★ and can WITHDRAW it. This is what the UI's "Withdraw — I don't know yet" means.
    //     It used to be impossible: the action called `openPolicyTask`, which refuses a
    //     provided input, so the only reachable transition was one-way into an answer.
    const withdrawn = value(
      await controller.actions.markFactUnknown({ patchId, key }),
      'markFactUnknown (withdraw)'
    );
    const withdrawnInput = withdrawn.factInputs.find((i) => i.key === key)!;
    expect(withdrawnInput.status).toBe('unknown');
    expect(withdrawn.status).toBe('awaiting_facts');
    // A candidate compiled from a withdrawn answer must not survive the withdrawal.
    expect(withdrawn.candidateVersionId).toBeNull();
    // Exactly ONE question is open at a time — toggling must not accumulate duplicates.
    const forKey = snapshot().policyTasks.filter(
      (t) => t.raisedByPatchId === patchId && t.factKey === key
    );
    expect(forKey.filter((t) => t.status === 'open')).toHaveLength(1);

    // But the ANSWERED one is not reopened or overwritten. Asked → answered → asked again is
    // three real events, and flattening them into one row would erase the fact that somebody
    // authorized a value and then thought better of it — which is exactly the history a
    // policy question exists to keep.
    expect(forKey.filter((t) => t.status === 'answered')).toHaveLength(1);
    expect(forKey).toHaveLength(2);
  });

  it('5. the merchant authorizes every required answer, with provenance', async () => {
    for (const input of current().factInputs) {
      if (input.status === 'provided') continue;
      const provided = await controller.actions.provideFact({
        patchId,
        key: input.key,
        value: valueFor(input.key),
        provenance: attestation(),
      });
      // A key whose slot rejects the shape we offered is a legitimate refusal, not a crash.
      expect(provided.ok || provided.code === 'invalid').toBe(true);
    }

    const patch = current();
    expect(patch.factInputs.some((i) => i.status === 'provided')).toBe(true);
    expect(patch.factInputs.every((i) => i.status === 'provided')).toBe(true);
    expect(patch.status).toBe('ready_for_eval');
  });

  it('6. compiling mints an immutable candidate and an approved fact revision', async () => {
    const factsBefore = snapshot().facts.length;
    candidate = value(await controller.actions.compileCandidate(patchId), 'compileCandidate');

    expect(candidate.parentVersionId).toBe(baseVersionId);
    expect(snapshot().facts.length).toBeGreaterThan(factsBefore);
    expect(current().candidateVersionId).toBe(candidate.id);
    // The compiled candidate must carry content the base version does not.
    expect(candidateOnlyArticles().length).toBeGreaterThan(0);
  });

  it('7. ★ the suite evaluates the CANDIDATE against the candidate corpus', async () => {
    evalRun = value(await controller.actions.runEval(patchId), 'runEval');

    expect(evalRun.candidate).not.toBeNull();
    expect(evalRun.candidate!.versionId).toBe(candidate.id);
    expect(evalRun.summary.regressedScenarioIds).toEqual([]);
    expect(evalRun.summary.candidatePassCount).toBeGreaterThanOrEqual(
      evalRun.summary.basePassCount
    );

    // ★★ THE REGRESSION THIS FILE EXISTS FOR ★★
    //
    // The provider used to pass the BASE search index into `runEval`, which applies one
    // options object to both variants — so the candidate retrieved against the base corpus
    // and an article the patch ADDS was invisible while grading the patch. Every scenario
    // came back "unchanged", the summary reported no regressions, and that clean result is
    // exactly what unlocks approval and promotion.
    //
    // Proof it is not happening: content that exists ONLY in the candidate manifest is
    // reachable in the candidate run, and (necessarily, but assert it anyway) never in the
    // base run. If the shared index ever comes back, `only.size` stays 0 on both sides and
    // this fails.
    const only = new Set<string>(candidateOnlyArticles().map(String));
    expect(only.size).toBeGreaterThan(0);
    expect(retrievedArticleIds(evalRun, 'candidate').some((id) => only.has(id))).toBe(true);
    expect(retrievedArticleIds(evalRun, 'base').some((id) => only.has(id))).toBe(false);

    // And the run itself must not have bumped the patch revision — an approval signs it.
    expect(current().candidateVersionId).toBe(candidate.id);
    expect(controller.select.latestEvalForPatch(patchId)!.id).toBe(evalRun.id);
  });

  it('8. approval signs the exact revision, content, candidate and run', async () => {
    const revision = current().revision;
    const approval = value(
      await controller.actions.approvePatch({
        patchId,
        evalRunId: evalRun.id,
        comment: 'Rate confirmed with the 3PL.',
      }),
      'approvePatch'
    );

    expect(approval.patchRevision).toBe(revision);
    expect(approval.candidateVersionId).toBe(candidate.id);
    expect(approval.evalRunId).toBe(evalRun.id);
    expect(approval.evalSummaryHash).toBe(evalRun.summaryHash);
    expect(snapshot().approvals[patchId].length).toBe(1);
    // Approval must not have moved the revision it just signed.
    expect(current().revision).toBe(revision);
  });

  it('9. preflight passes and promotion swaps the deployment atomically', async () => {
    const preflight = controller.select.preflightForPatch(patchId);
    expect(
      preflight?.ok,
      preflight?.checks
        .filter((c) => !c.passed)
        .map((c) => `${c.name}: ${c.detail}`)
        .join(' · ')
    ).toBe(true);

    const before = snapshot().deployment;
    const promoted = value(
      await controller.actions.promote({ patchId, evalRunId: evalRun.id }),
      'promote'
    );
    expect(promoted.deployment.primaryVersionId).toBe(candidate.id);
    expect(promoted.deployment.generation).toBe(before.generation + 1);

    // ★ ONE transaction. The patch and its cluster moved WITH the swap — they are not a
    // follow-up write whose result the action could discard, which is how a promotion used
    // to be able to succeed while leaving the patch and cluster claiming it had not.
    const data = snapshot();
    expect(data.deployment.primaryVersionId).toBe(candidate.id);
    expect(current().status).toBe('promoted');
    expect(current().approvedEvalRunId).toBe(evalRun.id);
    expect(clusterNow().status).toBe('patched');
    expect(data.transitions.at(-1)!.command).toBe('promote');
  });

  it('10. a NEW conversation now gets a grounded answer', async () => {
    const chat = value(
      await controller.actions.sendChat({ conversationId: null, text: ASK_INTERNATIONAL }),
      'sendChat (after promotion)'
    );

    expect(chat.frame.outcome).toBe('respond');
    expect(chat.gapCreated).toBe(false);
    expect(chat.frame.renderedText).toMatch(/Canada/);

    // Grounded, not merely worded well: the country list came from the authorized fact, and
    // the rendered text is exactly its provenance-bearing segments.
    const cited = chat.frame.segments.filter((s) => s.source.kind === 'fact');
    expect(cited.length).toBeGreaterThan(0);
    expect(chat.frame.renderedText).toBe(chat.frame.segments.map((s) => s.text).join(''));
  });

  it('11. rollback restores the previous behaviour and deletes nothing', async () => {
    const rolled = value(await controller.actions.rollbackTo(baseVersionId), 'rollbackTo');
    expect(rolled.primaryVersionId).toBe(baseVersionId);

    const chat = value(
      await controller.actions.sendChat({ conversationId: null, text: ASK_INTERNATIONAL }),
      'sendChat (after rollback)'
    );
    expect(chat.frame.outcome).toBe('abstain');
    expect(chat.gapCreated).toBe(true);

    // Rollback is a NEW FORWARD TRANSITION: history is appended to, never rewritten.
    const data = snapshot();
    expect(data.versions.some((v) => v.id === candidate.id)).toBe(true);
    expect(data.transitions.at(-1)!.command).toBe('rollback');
    expect(data.transitions.filter((t) => t.command === 'promote').length).toBe(1);
    // The eval run, the approval and the patch are all still there to be audited.
    expect(data.evalRuns.some((r) => r.id === evalRun.id)).toBe(true);
    expect(data.approvals[patchId].length).toBe(1);
  });

  // ── helpers over the live snapshot ─────────────────────────────────────────

  function current(): Patch {
    const patch = snapshot().patches.find((p) => p.id === patchId);
    if (!patch) throw new Error(`patch ${patchId} is not in the snapshot`);
    return patch;
  }

  function clusterNow(): GapCluster {
    const cluster = snapshot().clusters.find((c) => c.id === clusterId);
    if (!cluster) throw new Error(`cluster ${clusterId} is not in the snapshot`);
    return cluster;
  }

  /** Article ids present in the compiled candidate's manifest and absent from the base's. */
  function candidateOnlyArticles(): ArticleId[] {
    const base = controller.select.versionById(baseVersionId)!;
    const inBase = new Set(base.manifest.articles.map((a) => String(a.id)));
    return candidate.manifest.articles
      .map((a) => a.id)
      .filter((id) => !inBase.has(String(id)));
  }
});

/** Every article id the runtime actually looked at, per variant, across the whole run. */
function retrievedArticleIds(run: EvalRun, variant: 'base' | 'candidate'): string[] {
  return run.results
    .filter((r) => r.variant === variant)
    .flatMap((r) => r.frames)
    .flatMap((f) => [
      ...f.retrieval.candidates.map((c) => String(c.articleId)),
      ...(f.retrieval.selectedArticleId ? [String(f.retrieval.selectedArticleId)] : []),
    ]);
}

function attestation(): AuthoritativeProvenance {
  return {
    kind: 'merchant_attestation',
    attestedBy: ACTOR_IDS.clientAdmin,
    attestedAt: iso(new Date().toISOString()),
    note: 'Confirmed with our 3PL: we ship to Canada and the UK at a flat rate.',
  };
}

/** The shape a key wants. Mirrors what a merchant would type into the fact editor. */
function valueFor(key: FactKey): FactValue {
  if (String(key).includes('fee') || String(key).includes('cost')) {
    return { type: 'fee', amountCents: 1800, currency: 'USD' };
  }
  if (String(key).includes('window') || String(key).includes('days')) {
    return { type: 'window', days: 14 };
  }
  return { type: 'countries', included: ['Canada', 'the United Kingdom'], excluded: [] };
}

// ═══════════════════════════ never throws ═══════════════════════════

describe('every action returns an OpResult — nothing throws at the seam', () => {
  const missingPatch = 'pat.does-not-exist' as PatchId;
  const missingRun = 'evr.does-not-exist' as EvalRunId;
  const missingVersion = 'ver.does-not-exist' as VersionId;

  it('refuses nonsense with a rendered failure, never an exception', async () => {
    const { actions } = controller;
    const attempts: [string, Promise<OpResult<unknown>>][] = [
      ['sendChat', actions.sendChat({ conversationId: 'cnv.nope' as never, text: 'hi' })],
      ['draftPatch', actions.draftPatch('clu.nope' as ClusterId)],
      ['dismissCluster', actions.dismissCluster('clu.nope' as ClusterId)],
      [
        'provideFact',
        actions.provideFact({
          patchId: missingPatch,
          key: 'shipping.international.fee' as FactKey,
          value: { type: 'fee', amountCents: 1, currency: 'USD' },
          provenance: attestation(),
        }),
      ],
      [
        'markFactUnknown',
        actions.markFactUnknown({ patchId: missingPatch, key: 'nope.key' as FactKey }),
      ],
      ['compileCandidate', actions.compileCandidate(missingPatch)],
      ['runEval', actions.runEval(missingPatch)],
      [
        'approvePatch',
        actions.approvePatch({ patchId: missingPatch, evalRunId: missingRun, comment: '' }),
      ],
      ['previewCandidate', actions.previewCandidate(missingVersion)],
      ['stageCandidate', actions.stageCandidate({ versionId: missingVersion, canaryBps: 500 as never })],
      ['promote', actions.promote({ patchId: missingPatch, evalRunId: missingRun })],
      ['rollbackTo', actions.rollbackTo(missingVersion)],
      ['revokeFact', actions.revokeFact('fct.nope')],
    ];

    for (const [name, promise] of attempts) {
      const result = await promise.catch((error: unknown) => {
        throw new Error(`${name} THREW instead of returning a failure: ${String(error)}`);
      });
      expect(result.ok, `${name} should have refused`).toBe(false);
      if (!result.ok) {
        expect(typeof result.code, `${name} needs an error code`).toBe('string');
        expect(result.message.length, `${name} needs a readable message`).toBeGreaterThan(0);
      }
    }
  }, 60_000);

  it('a role without the capability is refused before anything is written', async () => {
    const viewer = seed.actors.find((a) => a.id === ACTOR_IDS.clientViewer)!;
    const readOnly = build(viewer, 'wiring-loop');
    const loaded = await readOnly.initialize();
    expect(loaded.ok).toBe(true);

    expect(readOnly.can('workspace.read')).toBe(true);
    expect(readOnly.can('deployment.promote')).toBe(false);

    const refused = await readOnly.actions.runAnalysis();
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe('forbidden');

    // Refused means REFUSED: nothing was written under the viewer's name.
    const before = controller.latest()!.snapshot.analysisRuns.length;
    const after = (await readOnly.load()).snapshot.analysisRuns.length;
    expect(after).toBe(before);
  }, 60_000);
});
