/**
 * The shared WorkspaceStore conformance suite.
 *
 * This file is the ONLY thing standing between two adapters and semantic drift, so it
 * tests behaviour a caller can observe through the port — never internals. Every adapter
 * runs the identical suite: if IndexedDB and Postgres both pass, a feature written against
 * one works unchanged against the other.
 *
 * It is deliberately heavy on the concurrency-critical commands, because those are the
 * ones a second implementation is most likely to get subtly wrong.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { bps, conversationId, factKey, gapId, scenarioId, versionId } from '@/core/ids';
import { runTurn } from '@/core/runtime';
import { deriveConversationState, isGapReasonCode } from '@/store/semantics';
import type { RecordChatTurnInput, ShopPatchStore } from '@/store/semantics';
import type {
  ContentHash,
  DecisionFrame,
  ReasonCode,
  OpErrorCode,
  OpResult,
  PatchApproval,
  PreflightReport,
  ScenarioId,
} from '@/core/types';
import * as F from './fixtures';

// ── helpers ──────────────────────────────────────────────────────────────────

async function ok<T>(op: Promise<OpResult<T>>): Promise<T> {
  const result = await op;
  if (!result.ok) {
    throw new Error(`expected success, got ${result.code}: ${result.message}`);
  }
  return result.value;
}

async function failure<T>(
  op: Promise<OpResult<T>>
): Promise<{ code: OpErrorCode; message: string; detail?: unknown }> {
  const result = await op;
  if (result.ok) throw new Error('expected failure, got success');
  return result;
}

/** A whole-store fingerprint. Used to prove that a rejected command changed nothing. */
async function census(store: ShopPatchStore) {
  return {
    facts: canonicalHash(await store.listFacts()),
    versions: canonicalHash(await store.listVersions()),
    deployment: canonicalHash(await store.getDeployment()),
    overlay: canonicalHash(await store.getOverlay()),
    transitions: canonicalHash(await store.listTransitions()),
    conversations: canonicalHash(await store.listConversations()),
    botRuns: canonicalHash(await store.listBotRuns()),
    gapEvents: canonicalHash(await store.listGapEvents()),
    analysisRuns: canonicalHash(await store.listAnalysisRuns()),
    clusters: canonicalHash(await store.listClusters()),
    patches: canonicalHash(await store.listPatches()),
    evalRuns: canonicalHash(await store.listEvalRuns()),
    audit: canonicalHash(await store.listAudit()),
    usage: canonicalHash(await store.listUsage()),
  };
}

function checkNamed(report: PreflightReport, name: string) {
  const found = report.checks.find((c) => c.name === name);
  if (!found) {
    throw new Error(
      `preflight report has no check named '${name}'; got ${report.checks
        .map((c) => c.name)
        .join(', ')}`
    );
  }
  return found;
}

/** Builds a fully promotable world: fact → patch → candidate → eval run → approval. */
async function setupPromotable(
  store: ShopPatchStore,
  options: {
    regressed?: ScenarioId[];
    /** Corrupt exactly one field of the otherwise-valid approval. */
    approval?: (valid: PatchApproval) => PatchApproval;
  } = {}
) {
  const fact = F.makeApprovedFact({
    key: 'shipping.international',
    revision: 1,
    value: { type: 'boolean', value: true },
  });
  await ok(store.insertFactRevision(fact));

  const deployment = await store.getDeployment();
  const patch = await ok(
    store.createPatch(
      F.makePatch({ id: 'pat_1', clusterId: 'clu_1', baseVersionId: deployment.primaryVersionId })
    )
  );

  const candidate = F.makeVersion({
    id: 'ver_cand',
    parentVersionId: deployment.primaryVersionId,
    manifest: F.makeManifest([F.snapshotOf(fact)]),
    compiledFromPatch: { patchId: patch.id, patchRevision: patch.revision },
    createdAt: F.at(10),
  });
  await ok(store.insertVersion(candidate));

  const run = F.makeEvalRun({
    id: 'evr_1',
    patchId: patch.id,
    patchRevision: patch.revision,
    base: F.makeSnapshotRef(),
    candidate: F.makeSnapshotRef({
      versionId: candidate.id,
      manifestHash: candidate.manifestHash,
    }),
    regressed: options.regressed,
  });
  await ok(store.insertEvalRun(run));

  const validApproval = F.makeApproval({
    id: 'apr_1',
    patchId: patch.id,
    patchRevision: patch.revision,
    behaviorHash: patch.behaviorHash,
    candidateVersionId: candidate.id,
    candidateManifestHash: candidate.manifestHash,
    evalRunId: run.id,
    evalSummaryHash: run.summaryHash,
  });
  const approval = options.approval ? options.approval(validApproval) : validApproval;
  await ok(store.putApproval(approval));

  return { fact, patch, candidate, run, approval, generation: deployment.generation };
}

// ═══════════════════════════ the suite ═══════════════════════════

export function runConformanceSuite(
  name: string,
  factory: () => Promise<ShopPatchStore>
): void {
  describe(`${name} — WorkspaceStore conformance`, () => {
    let store: ShopPatchStore;

    beforeEach(async () => {
      store = await factory();
    });

    // ── bootstrap ────────────────────────────────────────────────────────────

    describe('bootstrap', () => {
      it('exposes the bound workspace, bot and a stable seed deployment', async () => {
        expect((await store.getWorkspace()).id).toBe(F.WORKSPACE_ID);
        expect((await store.getBot()).id).toBe(F.BOT_ID);

        const deployment = await store.getDeployment();
        expect(deployment.primaryVersionId).toBe(F.SEED_VERSION_ID);
        expect(deployment.posture).toEqual({ state: 'stable' });
        expect(deployment.generation).toBe(0);

        expect(await store.getOverlay()).toMatchObject({ generation: 0, revokedFactIds: [] });
        expect(await store.seedManifestHash()).toBe(F.SEED_VERSION.manifestHash);
        expect(await store.listAudit()).toEqual([]);
      });

      it('hands out detached copies in both directions', async () => {
        // IndexedDB clones structurally; an in-memory adapter must not be sloppier, or a
        // caller holding a returned row could edit "immutable" storage in place.
        const fact = F.makeApprovedFact({
          key: 'returns.window',
          revision: 1,
          value: { type: 'window', days: 14 },
        });
        await ok(store.insertFactRevision(fact));

        const [read] = await store.listFacts();
        (read as { revision: number }).revision = 999;
        (read.value as { days: number }).days = 999;

        const [reread] = await store.listFacts();
        expect(reread.revision).toBe(1);
        expect(reread.value).toEqual({ type: 'window', days: 14 });

        // And mutating the caller's object after the write must not reach the store.
        const source = F.makeApprovedFact({
          key: 'shipping.pause',
          revision: 1,
          value: { type: 'window', days: 5 },
        });
        const pinnedHash = source.valueHash;
        await ok(store.insertFactRevision(source));
        (source.value as { days: number }).days = 777;

        const stored = await store.getFactByRef({
          key: source.key,
          revision: 1,
          valueHash: pinnedHash,
        });
        expect(stored?.value).toEqual({ type: 'window', days: 5 });
      });

      it('reset() returns the store to the seeded state', async () => {
        await ok(store.insertFactRevision(F.makeApprovedFact({ key: 'returns.window', revision: 1 })));
        await ok(
          store.insertVersion(F.makeVersion({ id: 'ver_extra', createdAt: F.at(5) }))
        );
        expect((await store.listFacts()).length).toBe(1);

        await store.reset();

        expect(await store.listFacts()).toEqual([]);
        expect((await store.listVersions()).map((v) => v.id)).toEqual([F.SEED_VERSION_ID]);
        expect((await store.getDeployment()).generation).toBe(0);
        expect(await store.listAudit()).toEqual([]);
      });
    });

    // ── ordering ─────────────────────────────────────────────────────────────

    describe('ordering is specified, not incidental', () => {
      it('lists versions ascending by (createdAt, id) regardless of insertion order', async () => {
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_c', createdAt: F.at(300) })));
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_b', createdAt: F.at(100) })));
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_a', createdAt: F.at(100) })));

        // ver_seed is at t=0; ver_a and ver_b tie on createdAt and break by id.
        expect((await store.listVersions()).map((v) => v.id)).toEqual([
          'ver_seed',
          'ver_a',
          'ver_b',
          'ver_c',
        ]);
      });

      it('lists facts ascending by (createdAt, id)', async () => {
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({ key: 'z.late', revision: 1, createdAt: F.at(200) })
          )
        );
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({ key: 'a.early', revision: 1, createdAt: F.at(100) })
          )
        );
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({ key: 'm.mid', revision: 1, createdAt: F.at(150) })
          )
        );

        expect((await store.listFacts()).map((f) => f.key)).toEqual(['a.early', 'm.mid', 'z.late']);
      });

      it('lists audit and usage ascending, and the ordering is stable across calls', async () => {
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_1', createdAt: F.at(1) })));
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_2', createdAt: F.at(2) })));
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_3', createdAt: F.at(3) })));

        const first = await store.listAudit();
        const second = await store.listAudit();
        expect(canonicalHash(first)).toBe(canonicalHash(second));
        for (let i = 1; i < first.length; i++) {
          const previous = first[i - 1];
          const current = first[i];
          expect(
            previous.createdAt < current.createdAt ||
              (previous.createdAt === current.createdAt && previous.id < current.id)
          ).toBe(true);
        }
      });
    });

    // ── fact resolution ──────────────────────────────────────────────────────

    describe('fact resolution (frozen rule)', () => {
      const KEY = factKey('returns.window');

      beforeEach(async () => {
        // rev 1 covers [t100, t300); rev 2 and rev 3 are open-ended from t200.
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({
              key: 'returns.window',
              revision: 1,
              value: { type: 'window', days: 14 },
              effectiveFrom: F.at(100),
              effectiveTo: F.at(300),
            })
          )
        );
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({
              key: 'returns.window',
              revision: 2,
              value: { type: 'window', days: 30 },
              effectiveFrom: F.at(200),
              effectiveTo: null,
            })
          )
        );
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({
              key: 'returns.window',
              revision: 3,
              value: { type: 'window', days: 60 },
              effectiveFrom: F.at(200),
              effectiveTo: null,
            })
          )
        );
      });

      it('picks the HIGHEST matching revision when several windows overlap', async () => {
        const resolved = await store.resolveApprovedFact(KEY, F.at(250));
        expect(resolved?.revision).toBe(3);
      });

      it('treats effectiveFrom as INCLUSIVE', async () => {
        expect((await store.resolveApprovedFact(KEY, F.at(99)))).toBeNull();
        expect((await store.resolveApprovedFact(KEY, F.at(100)))?.revision).toBe(1);
      });

      it('treats effectiveTo as EXCLUSIVE', async () => {
        // Only rev 1 has a bounded window; at its effectiveTo it must drop out, leaving
        // the open-ended revisions to win.
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({
              key: 'shipping.pause',
              revision: 1,
              effectiveFrom: F.at(100),
              effectiveTo: F.at(200),
            })
          )
        );
        const k = factKey('shipping.pause');
        expect((await store.resolveApprovedFact(k, F.at(199)))?.revision).toBe(1);
        expect(await store.resolveApprovedFact(k, F.at(200))).toBeNull();
      });

      it('never resolves draft or revoked facts', async () => {
        await ok(
          store.insertFactRevision(
            F.makeUnapprovedFact({ key: 'discount.authority', revision: 1, status: 'draft' })
          )
        );
        await ok(
          store.insertFactRevision(
            F.makeUnapprovedFact({ key: 'discount.authority', revision: 2, status: 'revoked' })
          )
        );
        expect(await store.resolveApprovedFact(factKey('discount.authority'), F.at(500))).toBeNull();
      });

      it('does not resolve superseded facts (historical queries only)', async () => {
        await ok(
          store.insertFactRevision(
            F.makeApprovedFact({ key: 'legacy.policy', revision: 1, status: 'superseded' })
          )
        );
        expect(await store.resolveApprovedFact(factKey('legacy.policy'), F.at(500))).toBeNull();
      });

      it('returns null for a key that does not exist', async () => {
        expect(await store.resolveApprovedFact(factKey('nope.nothing'), F.at(500))).toBeNull();
      });
    });

    // ── insert-only ──────────────────────────────────────────────────────────

    describe('insert-only invariants', () => {
      it("rejects re-writing an existing (key, revision) with 'immutable'", async () => {
        const original = F.makeApprovedFact({
          key: 'returns.window',
          revision: 1,
          value: { type: 'window', days: 14 },
        });
        await ok(store.insertFactRevision(original));

        const tampered = F.makeApprovedFact({
          key: 'returns.window',
          revision: 1,
          value: { type: 'window', days: 999 },
        });
        const before = await census(store);
        expect((await failure(store.insertFactRevision(tampered))).code).toBe('immutable');
        expect(await census(store)).toEqual(before);

        // The pinned value is untouched, which is what makes a FactRef trustworthy.
        const stored = await store.getFactByRef({
          key: original.key,
          revision: 1,
          valueHash: original.valueHash,
        });
        expect(stored?.value).toEqual({ type: 'window', days: 14 });
      });

      it("rejects re-writing an existing version id with 'immutable'", async () => {
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_x', createdAt: F.at(10) })));
        const before = await census(store);
        const result = await failure(
          store.insertVersion(F.makeVersion({ id: 'ver_x', label: 'different', createdAt: F.at(11) }))
        );
        expect(result.code).toBe('immutable');
        expect(await census(store)).toEqual(before);
        expect((await store.getVersion(versionId('ver_x')))?.label).toBe('ver_x');
      });

      it('freezes an AnalysisRun and its clusters once written', async () => {
        const run = F.makeAnalysisRun({ id: 'anr_1' });
        await ok(store.saveAnalysis(run, [F.makeCluster({ id: 'clu_1', analysisRunId: 'anr_1' })]));
        const before = await census(store);
        const again = await failure(
          store.saveAnalysis(run, [F.makeCluster({ id: 'clu_2', analysisRunId: 'anr_1' })])
        );
        expect(again.code).toBe('immutable');
        expect(await census(store)).toEqual(before);
      });
    });

    // ── getFactByRef ─────────────────────────────────────────────────────────

    describe('getFactByRef', () => {
      it('returns the exact (key, revision) row when the valueHash matches', async () => {
        const fact = F.makeApprovedFact({ key: 'returns.window', revision: 2 });
        await ok(store.insertFactRevision(fact));
        const found = await store.getFactByRef({
          key: fact.key,
          revision: 2,
          valueHash: fact.valueHash,
        });
        expect(found?.id).toBe(fact.id);
      });

      it('returns null on a valueHash mismatch so callers can report hash_mismatch', async () => {
        const fact = F.makeApprovedFact({ key: 'returns.window', revision: 2 });
        await ok(store.insertFactRevision(fact));
        const found = await store.getFactByRef({
          key: fact.key,
          revision: 2,
          valueHash: canonicalHash('not-the-stored-value') as ContentHash,
        });
        expect(found).toBeNull();
      });

      it('returns null for an unknown revision', async () => {
        const fact = F.makeApprovedFact({ key: 'returns.window', revision: 2 });
        await ok(store.insertFactRevision(fact));
        expect(
          await store.getFactByRef({ key: fact.key, revision: 7, valueHash: fact.valueHash })
        ).toBeNull();
      });
    });

    // ── recordChatTurn ───────────────────────────────────────────────────────

    describe('recordChatTurn', () => {
      const CONVERSATION = F.makeConversation({ id: 'cnv_1' }).id;

      beforeEach(async () => {
        // The seed manifest embeds this fact's snapshot; the ledger must hold the row it
        // was projected from, which is also what makes it revocable.
        await ok(store.insertFactRevision(F.returnsWindowFact()));
        await ok(store.startConversation(F.makeConversation({ id: 'cnv_1' })));
      });

      const turn = (over: Partial<RecordChatTurnInput> = {}): RecordChatTurnInput => ({
        conversationId: CONVERSATION,
        shopperText: F.ANSWERABLE_QUESTION,
        idempotencyKey: F.freshKey(),
        ...over,
      });

      /** What the runtime WOULD produce for this conversation right now. */
      async function expectedTurn(shopperText: string) {
        const conversation = await store.getConversation(CONVERSATION);
        const version = await store.getVersion(conversation!.assignedVersionId);
        const overlay = await store.getOverlay();
        const priorMessages = await store.listMessages(CONVERSATION);
        const runs = (await store.listBotRuns()).filter((r) => r.conversationId === CONVERSATION);
        return runTurn({
          manifest: version!.manifest,
          overlay,
          stateBefore: deriveConversationState(runs),
          shopperMessage: shopperText,
          history: priorMessages.map((m) => ({ role: m.role, text: m.text })),
        });
      }

      it('persists exactly what the runtime decided, not what the caller says happened', async () => {
        const expected = await expectedTurn(F.ANSWERABLE_QUESTION);
        const result = await ok(store.recordChatTurn(turn()));

        // The bot message is trusted-renderer output, byte for byte.
        expect(result.messages[1].text).toBe(expected.frame.renderedText);
        expect(canonicalHash(result.botRun.frame)).toBe(canonicalHash(expected.frame));

        // The snapshot is derived from the conversation's pinned version + live overlay.
        expect(result.botRun.snapshot).toEqual({
          versionId: F.SEED_VERSION_ID,
          manifestHash: F.SEED_VERSION.manifestHash,
          overlayGeneration: 0,
        });
      });

      it('writes all six records atomically for a non-gap turn (and no gap)', async () => {
        // Measured as a DELTA, not an absolute count: setup commands legitimately write
        // their own audit events, and pinning the total here would make this test fail
        // whenever an unrelated command starts auditing itself — which is behaviour we
        // want, not behaviour we want to be warned about.
        const auditBefore = (await store.listAudit()).length;

        const result = await ok(store.recordChatTurn(turn()));

        expect(isGapReasonCode(result.botRun.frame.reasonCode)).toBe(false);
        expect(result.messages).toHaveLength(2);
        expect(result.messages[0].role).toBe('shopper');
        expect(result.messages[1].role).toBe('bot');
        expect(result.gap).toBeNull();

        expect(await store.listMessages(CONVERSATION)).toHaveLength(2);
        expect(await store.listBotRuns()).toHaveLength(1);
        expect(await store.listGapEvents()).toHaveLength(0);
        expect((await store.listAudit()).length - auditBefore).toBe(1);
        expect((await store.listUsage()).filter((u) => u.eventType === 'chat_turn')).toHaveLength(1);
      });

      // The gap rule is `isGapReasonCode`, exercised exhaustively over every ReasonCode in
      // tests/store/semantics.test.ts. Here we prove the STORE obeys it for real runtime
      // outcomes rather than for a reason code the caller chose.
      const outcomes: [string, string][] = [
        ['an answered policy question', F.ANSWERABLE_QUESTION],
        ['an unanswerable question', F.UNANSWERABLE_QUESTION],
        ['an escalation', F.ESCALATING_QUESTION],
      ];

      for (const [label, shopperText] of outcomes) {
        it(`creates a GapEvent exactly when the decided reason code is a gap code — ${label}`, async () => {
          const result = await ok(store.recordChatTurn(turn({ shopperText })));
          const reason = result.botRun.frame.reasonCode;
          const shouldGap = isGapReasonCode(reason);

          expect(result.gap !== null).toBe(shouldGap);
          expect(await store.listGapEvents()).toHaveLength(shouldGap ? 1 : 0);
          if (result.gap) {
            expect(result.gap.reasonCode).toBe(reason);
            expect(result.gap.botRunId).toBe(result.botRun.id);
            expect(result.gap.question).toBe(shopperText);
            expect(result.gap.versionId).toBe(result.botRun.snapshot.versionId);
          }
        });
      }

      it('covers both sides of the gap rule across the fixture corpus', async () => {
        const reasons: ReasonCode[] = [];
        for (const [, shopperText] of outcomes) {
          const result = await ok(store.recordChatTurn(turn({ shopperText })));
          reasons.push(result.botRun.frame.reasonCode);
        }
        // Guards against the corpus drifting into only-gaps or only-answers, which would
        // make the per-outcome assertions above vacuous.
        expect(reasons.some(isGapReasonCode)).toBe(true);
        expect(reasons.some((r) => !isGapReasonCode(r))).toBe(true);
      });

      it('assigns gapless sequences itself, never taking them from the caller', async () => {
        const first = await ok(store.recordChatTurn(turn()));
        const second = await ok(store.recordChatTurn(turn({ shopperText: 'and to mexico?' })));

        expect(first.messages.map((m) => m.sequence)).toEqual([1, 2]);
        expect(second.messages.map((m) => m.sequence)).toEqual([3, 4]);

        const messages = await store.listMessages(CONVERSATION);
        expect(messages.map((m) => m.sequence)).toEqual([1, 2, 3, 4]);
        expect(messages.map((m) => m.role)).toEqual(['shopper', 'bot', 'shopper', 'bot']);
      });

      it('replaying the same key with the same payload returns the original with replayed:true', async () => {
        const input = turn({ idempotencyKey: F.key('turn_replay') });
        const first = await ok(store.recordChatTurn(input));
        const before = await census(store);

        const replay = await store.recordChatTurn(input);
        expect(replay.ok).toBe(true);
        if (!replay.ok) throw new Error('unreachable');
        expect(replay.replayed).toBe(true);
        expect(replay.value.botRun.id).toBe(first.botRun.id);
        expect(replay.value.messages.map((m) => m.id)).toEqual(first.messages.map((m) => m.id));

        // No duplicate rows anywhere.
        expect(await census(store)).toEqual(before);
        expect(await store.listMessages(CONVERSATION)).toHaveLength(2);
        expect(await store.listBotRuns()).toHaveLength(1);
      });

      it("replaying the same key with a DIFFERENT payload returns 'conflict' and writes nothing", async () => {
        const input = turn({ idempotencyKey: F.key('turn_conflict') });
        await ok(store.recordChatTurn(input));
        const before = await census(store);

        const result = await failure(
          store.recordChatTurn({ ...input, shopperText: 'a different question' })
        );
        expect(result.code).toBe('conflict');
        expect(await census(store)).toEqual(before);
      });

      it('rejects a turn on an unknown conversation without writing anything', async () => {
        const before = await census(store);
        const result = await failure(
          store.recordChatTurn(turn({ conversationId: F.makeConversation({ id: 'cnv_ghost' }).id }))
        );
        expect(result.code).toBe('not_found');
        expect(await census(store)).toEqual(before);
      });

      // ── the frame is a claim, never a record ──

      it('accepts a supplied frame that matches what the runtime produced', async () => {
        const expected = await expectedTurn(F.ANSWERABLE_QUESTION);
        const result = await ok(
          store.recordChatTurn(
            turn({
              frame: expected.frame,
              stateAfter: expected.stateAfter,
              snapshot: {
                versionId: F.SEED_VERSION_ID,
                manifestHash: F.SEED_VERSION.manifestHash,
                overlayGeneration: 0,
              },
            })
          )
        );
        expect(canonicalHash(result.botRun.frame)).toBe(canonicalHash(expected.frame));
      });

      it('REJECTS a fabricated frame instead of persisting it', async () => {
        const expected = await expectedTurn(F.ANSWERABLE_QUESTION);
        const forged: DecisionFrame = {
          ...expected.frame,
          renderedText: 'Yes! We offer a full 10-year refund on everything, no questions asked.',
          outcome: 'respond',
          reasonCode: 'answered_from_article',
        };

        const before = await census(store);
        const result = await failure(store.recordChatTurn(turn({ frame: forged })));

        expect(result.code).toBe('precondition_failed');
        expect(await census(store)).toEqual(before);
        expect(await store.listMessages(CONVERSATION)).toHaveLength(0);
        expect(await store.listBotRuns()).toHaveLength(0);
      });

      it('REJECTS a supplied stateAfter the runtime would not have produced', async () => {
        const before = await census(store);
        const result = await failure(
          store.recordChatTurn(
            turn({
              stateAfter: {
                activePlaybookId: null,
                slots: { size: '11' } as never,
                turnNumber: 99,
                handledObjections: ['price'],
              },
            })
          )
        );
        expect(result.code).toBe('precondition_failed');
        expect(await census(store)).toEqual(before);
      });

      it('REJECTS a turn pinned to a stale overlay generation, so a revocation cannot be raced', async () => {
        // The caller renders a turn at overlay generation 0…
        const stalePin = {
          versionId: F.SEED_VERSION_ID,
          manifestHash: F.SEED_VERSION.manifestHash,
          overlayGeneration: 0,
        };
        // …and a revocation commits before the turn is written.
        await ok(
          store.revokeFact({
            factId: F.returnsWindowFact().id,
            expectedOverlayGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        );

        const before = await census(store);
        const result = await failure(store.recordChatTurn(turn({ snapshot: stalePin })));
        expect(result.code).toBe('conflict');
        expect(await census(store)).toEqual(before);
        expect(await store.listMessages(CONVERSATION)).toHaveLength(0);
      });

      it('answers differently once the underlying fact is revoked', async () => {
        const answered = await ok(store.recordChatTurn(turn()));
        expect(answered.gap).toBeNull();

        await ok(
          store.revokeFact({
            factId: F.returnsWindowFact().id,
            expectedOverlayGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        );

        // Same question, same pinned version — but the live overlay now forbids the fact,
        // so the store records an abstention and a gap rather than the old answer.
        const afterRevocation = await ok(store.recordChatTurn(turn()));
        expect(afterRevocation.botRun.snapshot.overlayGeneration).toBe(1);
        expect(afterRevocation.gap).not.toBeNull();
        expect(afterRevocation.gap?.reasonCode).toBe('fact_revoked');
        expect(afterRevocation.messages[1].text).not.toBe(answered.messages[1].text);
      });

      it('rejects a turn whose pinned version is not runnable, writing nothing', async () => {
        const broken = F.makeVersion({
          id: 'ver_broken',
          // No approved copy at all: the renderer refuses rather than inventing an apology.
          manifest: {
            ...F.makeManifest([]),
            copy: [],
            templates: [],
            articles: [],
            playbooks: [],
          },
          createdAt: F.at(5),
        });
        await ok(store.insertVersion(broken));
        await ok(
          store.startConversation(
            F.makeConversation({ id: 'cnv_broken', assignedVersionId: broken.id })
          )
        );

        const before = await census(store);
        const result = await failure(
          store.recordChatTurn(
            turn({ conversationId: F.makeConversation({ id: 'cnv_broken' }).id })
          )
        );
        expect(result.code).toBe('invalid');
        expect(await census(store)).toEqual(before);
      });

      it('derives ConversationState from the BotRun log', async () => {
        expect(await store.getConversationState(CONVERSATION)).toEqual({
          activePlaybookId: null,
          slots: {},
          turnNumber: 0,
          handledObjections: [],
        });

        await ok(store.recordChatTurn(turn()));
        await ok(store.recordChatTurn(turn({ shopperText: F.ESCALATING_QUESTION })));

        const state = await store.getConversationState(CONVERSATION);
        expect(state.turnNumber).toBe(2);

        const runs = (await store.listBotRuns()).filter((r) => r.conversationId === CONVERSATION);
        expect(state.slots).toEqual(runs[runs.length - 1].frame.slotsAfter);
      });
    });

    // ── updatePatch ──────────────────────────────────────────────────────────

    describe('updatePatch optimistic concurrency', () => {
      it('bumps the revision on every edit and derives behaviorHash from behaviour-affecting fields only', async () => {
        const created = await ok(
          store.createPatch(
            F.makePatch({ id: 'pat_1', clusterId: 'clu_1', baseVersionId: F.SEED_VERSION_ID })
          )
        );
        expect(created.revision).toBe(0);
        // The store derives the hash; the fixture ships a deliberate placeholder.
        expect(created.behaviorHash).not.toBe(
          F.makePatch({ id: 'pat_1', clusterId: 'clu_1', baseVersionId: F.SEED_VERSION_ID })
            .behaviorHash
        );

        // Workflow metadata (status, evidence) is NOT behaviour-affecting: the revision
        // still bumps, but the behaviour hash must not move.
        const staged = await ok(
          store.updatePatch({
            patchId: created.id,
            expectedRevision: 0,
            mutate: (p) => ({
              ...p,
              status: 'ready_for_eval',
              evidence: [
                {
                  gapEventId: gapId('gap_a'),
                  conversationId: conversationId('cnv_1'),
                  quotedQuestion: 'do you ship to canada?',
                },
              ],
            }),
          })
        );
        expect(staged.revision).toBe(1);
        expect(staged.behaviorHash).toBe(created.behaviorHash);

        // The article binding and the fact inputs ARE behaviour-affecting.
        const rebound = await ok(
          store.updatePatch({
            patchId: created.id,
            expectedRevision: 1,
            mutate: (p) => ({
              ...p,
              factInputs: [
                { status: 'unknown', key: factKey('returns.window'), policyTaskId: null },
              ],
            }),
          })
        );
        expect(rebound.revision).toBe(2);
        expect(rebound.behaviorHash).not.toBe(staged.behaviorHash);

        const retitled = await ok(
          store.updatePatch({
            patchId: created.id,
            expectedRevision: 2,
            mutate: (p) => ({ ...p, proposedArticle: { ...p.proposedArticle, title: 'Renamed' } }),
          })
        );
        expect(retitled.behaviorHash).not.toBe(rebound.behaviorHash);
      });

      it("returns 'conflict' on a stale expectedRevision and changes nothing", async () => {
        const created = await ok(
          store.createPatch(
            F.makePatch({ id: 'pat_1', clusterId: 'clu_1', baseVersionId: F.SEED_VERSION_ID })
          )
        );
        await ok(
          store.updatePatch({
            patchId: created.id,
            expectedRevision: 0,
            mutate: (p) => ({ ...p, status: 'ready_for_eval' }),
          })
        );

        const before = await census(store);
        const result = await failure(
          store.updatePatch({
            patchId: created.id,
            expectedRevision: 0,
            mutate: (p) => ({ ...p, status: 'abandoned' }),
          })
        );
        expect(result.code).toBe('conflict');
        expect(await census(store)).toEqual(before);
        expect((await store.getPatch(created.id))?.status).toBe('ready_for_eval');
        expect((await store.getPatch(created.id))?.revision).toBe(1);
      });

      it('refuses to let mutate rewrite identity or provenance fields', async () => {
        const created = await ok(
          store.createPatch(
            F.makePatch({ id: 'pat_1', clusterId: 'clu_1', baseVersionId: F.SEED_VERSION_ID })
          )
        );
        const updated = await ok(
          store.updatePatch({
            patchId: created.id,
            expectedRevision: 0,
            mutate: (p) => ({
              ...p,
              id: F.makePatch({ id: 'pat_evil', clusterId: 'clu_1', baseVersionId: F.SEED_VERSION_ID }).id,
              createdAt: F.at(9999),
              revision: 500,
            }),
          })
        );
        expect(updated.id).toBe(created.id);
        expect(updated.createdAt).toBe(created.createdAt);
        expect(updated.revision).toBe(1);
        expect(await store.listPatches()).toHaveLength(1);
      });
    });

    // ── deployment commands ──────────────────────────────────────────────────

    describe('deployment commands', () => {
      it('previews and stages a candidate, CAS-ing on generation each time', async () => {
        const candidate = F.makeVersion({ id: 'ver_cand', createdAt: F.at(10) });
        await ok(store.insertVersion(candidate));

        const previewed = await ok(
          store.previewCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        );
        expect(previewed.posture).toEqual({
          state: 'previewing',
          candidateVersionId: candidate.id,
        });
        expect(previewed.generation).toBe(1);

        const staged = await ok(
          store.stageCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: 1,
            idempotencyKey: F.freshKey(),
            canaryBps: bps(500),
          })
        );
        expect(staged.posture).toEqual({
          state: 'staged',
          candidateVersionId: candidate.id,
          canaryBps: 500,
        });
        expect(staged.generation).toBe(2);
        expect(await store.listTransitions()).toHaveLength(2);
      });

      it("returns 'conflict' on a stale expectedGeneration and changes nothing", async () => {
        const candidate = F.makeVersion({ id: 'ver_cand', createdAt: F.at(10) });
        await ok(store.insertVersion(candidate));
        await ok(
          store.previewCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        );

        const before = await census(store);
        const result = await failure(
          store.previewCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        );
        expect(result.code).toBe('conflict');
        expect(await census(store)).toEqual(before);
      });

      it('is idempotent by key', async () => {
        const candidate = F.makeVersion({ id: 'ver_cand', createdAt: F.at(10) });
        await ok(store.insertVersion(candidate));
        const cmd = {
          candidateVersionId: candidate.id,
          expectedGeneration: 0,
          idempotencyKey: F.key('preview_once'),
        };
        const first = await ok(store.previewCandidate(cmd));
        const before = await census(store);

        const replay = await store.previewCandidate(cmd);
        expect(replay.ok).toBe(true);
        if (!replay.ok) throw new Error('unreachable');
        expect(replay.replayed).toBe(true);
        expect(replay.value.generation).toBe(first.generation);
        expect(await census(store)).toEqual(before);
      });
    });

    // ── promotion ────────────────────────────────────────────────────────────

    describe('promoteCandidate', () => {
      it('swaps the primary version, stabilises the posture and bumps the generation', async () => {
        const { candidate, patch, run, generation } = await setupPromotable(store);

        const promoted = await ok(
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation,
            idempotencyKey: F.freshKey(),
            patchId: patch.id,
            evalRunId: run.id,
          })
        );

        expect(promoted.preflight.ok).toBe(true);
        expect(promoted.preflight.checks.every((c) => c.passed)).toBe(true);
        expect(promoted.deployment.primaryVersionId).toBe(candidate.id);
        expect(promoted.deployment.posture).toEqual({ state: 'stable' });
        expect(promoted.deployment.generation).toBe(generation + 1);

        const transitions = await store.listTransitions();
        expect(transitions).toHaveLength(1);
        expect(transitions[0]).toMatchObject({
          command: 'promote',
          fromPrimaryVersionId: F.SEED_VERSION_ID,
          toPrimaryVersionId: candidate.id,
          fromGeneration: 0,
          toGeneration: 1,
          patchId: patch.id,
          evalRunId: run.id,
        });
      });

      it('lets exactly ONE of two concurrent promotions with the same expectedGeneration win', async () => {
        const { candidate, patch, run, generation } = await setupPromotable(store);

        const [a, b] = await Promise.all([
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation,
            idempotencyKey: F.key('promote_a'),
            patchId: patch.id,
            evalRunId: run.id,
          }),
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation,
            idempotencyKey: F.key('promote_b'),
            patchId: patch.id,
            evalRunId: run.id,
          }),
        ]);

        const winners = [a, b].filter((r) => r.ok);
        const losers = [a, b].filter((r) => !r.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect(losers[0].ok).toBe(false);
        if (losers[0].ok) throw new Error('unreachable');
        expect(losers[0].code).toBe('conflict');

        // The loser changed nothing: one swap, one transition, one promote audit event.
        const deployment = await store.getDeployment();
        expect(deployment.generation).toBe(generation + 1);
        expect(deployment.primaryVersionId).toBe(candidate.id);
        expect(await store.listTransitions()).toHaveLength(1);
        expect(
          (await store.listAudit()).filter((e) => e.action === 'deployment.promote')
        ).toHaveLength(1);
      });

      it("is blocked by ANY regressed scenario with 'blocked_by_regression'", async () => {
        const { candidate, patch, run, generation } = await setupPromotable(store, {
          regressed: [scenarioId('scn_regressed')],
        });
        const before = await census(store);

        const result = await failure(
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation,
            idempotencyKey: F.freshKey(),
            patchId: patch.id,
            evalRunId: run.id,
          })
        );

        expect(result.code).toBe('blocked_by_regression');
        const report = result.detail as PreflightReport;
        expect(report.ok).toBe(false);
        expect(checkNamed(report, 'no_regressed_scenarios').passed).toBe(false);
        expect(checkNamed(report, 'required_facts_available').passed).toBe(true);
        expect(await census(store)).toEqual(before);
      });

      it("is blocked with 'missing_required_facts' when an embedded fact was revoked", async () => {
        const { candidate, patch, run, fact, generation } = await setupPromotable(store);

        const overlay = await store.getOverlay();
        await ok(
          store.revokeFact({
            factId: fact.id,
            expectedOverlayGeneration: overlay.generation,
            idempotencyKey: F.freshKey(),
          })
        );

        const before = await census(store);
        const result = await failure(
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            // Revocation bumps the OVERLAY generation, not the deployment generation.
            expectedGeneration: generation,
            idempotencyKey: F.freshKey(),
            patchId: patch.id,
            evalRunId: run.id,
          })
        );

        expect(result.code).toBe('missing_required_facts');
        const report = result.detail as PreflightReport;
        expect(checkNamed(report, 'required_facts_available').passed).toBe(false);
        expect(checkNamed(report, 'no_regressed_scenarios').passed).toBe(true);
        expect(await census(store)).toEqual(before);
      });

      it('is blocked when the approval signs a stale patch revision and NOTHING else is stale', async () => {
        const { patch, generation } = await setupPromotable(store);

        // The merchant edits the patch: revision 0 → 1. A fresh candidate and eval run are
        // then compiled from revision 1, so the ONLY stale thing left in the world is the
        // revision the approval signed — which must be enough to block on its own.
        const edited = await ok(
          store.updatePatch({
            patchId: patch.id,
            expectedRevision: patch.revision,
            mutate: (p) => ({
              ...p,
              factInputs: [{ status: 'unknown', key: factKey('returns.window'), policyTaskId: null }],
            }),
          })
        );
        expect(edited.revision).toBe(1);

        const fact = F.makeApprovedFact({
          key: 'shipping.international',
          revision: 1,
          value: { type: 'boolean', value: true },
        });
        const candidate2 = F.makeVersion({
          id: 'ver_cand2',
          parentVersionId: edited.baseVersionId,
          manifest: F.makeManifest([F.snapshotOf(fact)]),
          compiledFromPatch: { patchId: edited.id, patchRevision: edited.revision },
          createdAt: F.at(20),
        });
        await ok(store.insertVersion(candidate2));
        const run2 = F.makeEvalRun({
          id: 'evr_2',
          patchId: edited.id,
          patchRevision: edited.revision,
          base: F.makeSnapshotRef(),
          candidate: F.makeSnapshotRef({
            versionId: candidate2.id,
            manifestHash: candidate2.manifestHash,
          }),
        });
        await ok(store.insertEvalRun(run2));

        // Matches the CURRENT behaviorHash, candidate and eval run — only patchRevision lags.
        await ok(
          store.putApproval(
            F.makeApproval({
              id: 'apr_stale_revision',
              patchId: edited.id,
              patchRevision: patch.revision,
              behaviorHash: edited.behaviorHash,
              candidateVersionId: candidate2.id,
              candidateManifestHash: candidate2.manifestHash,
              evalRunId: run2.id,
              evalSummaryHash: run2.summaryHash,
            })
          )
        );

        const before = await census(store);
        const result = await failure(
          store.promoteCandidate({
            candidateVersionId: candidate2.id,
            expectedGeneration: generation,
            idempotencyKey: F.freshKey(),
            patchId: edited.id,
            evalRunId: run2.id,
          })
        );

        expect(result.code).toBe('precondition_failed');
        const report = result.detail as PreflightReport;
        // Everything else is current — it is the SIGNATURE that is stale.
        expect(checkNamed(report, 'candidate_compiled_from_current_patch_revision').passed).toBe(true);
        expect(checkNamed(report, 'eval_run_matches_candidate').passed).toBe(true);
        expect(checkNamed(report, 'no_regressed_scenarios').passed).toBe(true);
        expect(checkNamed(report, 'required_facts_available').passed).toBe(true);
        expect(checkNamed(report, 'approval_signs_current_state').passed).toBe(false);
        expect(await census(store)).toEqual(before);
      });

      // Each case corrupts exactly ONE field of an otherwise-valid approval, so the check
      // cannot pass for an unrelated reason.
      const corruptions: [string, (a: PatchApproval) => PatchApproval][] = [
        ['a rejection rather than an approval', (a) => ({ ...a, decision: 'rejected' })],
        [
          'a stale behaviorHash',
          (a) => ({ ...a, behaviorHash: canonicalHash('earlier-content') as ContentHash }),
        ],
        [
          'a different candidate version',
          (a) => ({ ...a, candidateVersionId: versionId('ver_elsewhere') }),
        ],
        [
          "a different eval run's summary",
          (a) => ({ ...a, evalSummaryHash: canonicalHash('other-summary') as ContentHash }),
        ],
      ];

      for (const [label, corrupt] of corruptions) {
        it(`is blocked when the only approval carries ${label}`, async () => {
          const { candidate, patch, run, generation } = await setupPromotable(store, {
            approval: corrupt,
          });
          const before = await census(store);
          const result = await failure(
            store.promoteCandidate({
              candidateVersionId: candidate.id,
              expectedGeneration: generation,
              idempotencyKey: F.freshKey(),
              patchId: patch.id,
              evalRunId: run.id,
            })
          );
          expect(result.code).toBe('precondition_failed');
          expect(
            checkNamed(result.detail as PreflightReport, 'approval_signs_current_state').passed
          ).toBe(false);
          expect(await census(store)).toEqual(before);
        });
      }

      it('is blocked when the candidate was compiled from a superseded patch revision', async () => {
        const { candidate, patch, run, generation } = await setupPromotable(store);
        await ok(
          store.updatePatch({
            patchId: patch.id,
            expectedRevision: patch.revision,
            mutate: (p) => ({ ...p, proposedArticle: { ...p.proposedArticle, topic: 'returns' } }),
          })
        );

        const result = await failure(
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation,
            idempotencyKey: F.freshKey(),
            patchId: patch.id,
            evalRunId: run.id,
          })
        );
        expect(result.code).toBe('precondition_failed');
        expect(
          checkNamed(result.detail as PreflightReport, 'candidate_compiled_from_current_patch_revision')
            .passed
        ).toBe(false);
      });

      it('never gets the chance: a version whose manifestHash lies is refused at insert', async () => {
        const { patch } = await setupPromotable(store);
        const fact = F.makeApprovedFact({
          key: 'shipping.international',
          revision: 1,
          value: { type: 'boolean', value: true },
        });
        const tampered = F.makeVersion({
          id: 'ver_tampered',
          parentVersionId: F.SEED_VERSION_ID,
          manifest: F.makeManifest([F.snapshotOf(fact)]),
          compiledFromPatch: { patchId: patch.id, patchRevision: patch.revision },
          manifestHash: canonicalHash('wrong') as ContentHash,
          createdAt: F.at(30),
        });

        const before = await census(store);
        expect((await failure(store.insertVersion(tampered))).code).toBe('invalid');
        expect(await census(store)).toEqual(before);
        expect(await store.getVersion(tampered.id)).toBeNull();
        // `candidate_manifest_hash_matches` remains in preflight as defence in depth for
        // rows written before this validation existed.
      });

      it("reports 'conflict' with a full preflight report when the generation is stale", async () => {
        const { candidate, patch, run, generation } = await setupPromotable(store);
        const result = await failure(
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation + 7,
            idempotencyKey: F.freshKey(),
            patchId: patch.id,
            evalRunId: run.id,
          })
        );
        expect(result.code).toBe('conflict');
        expect(checkNamed(result.detail as PreflightReport, 'generation_matches').passed).toBe(false);
      });
    });

    // ── rollback ─────────────────────────────────────────────────────────────

    describe('rollbackTo', () => {
      it('creates a NEW forward transition and leaves prior versions and transitions byte-identical', async () => {
        const { candidate, patch, run, generation } = await setupPromotable(store);
        await ok(
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation,
            idempotencyKey: F.freshKey(),
            patchId: patch.id,
            evalRunId: run.id,
          })
        );

        const versionsBefore = await store.listVersions();
        const transitionsBefore = await store.listTransitions();

        const rolledBack = await ok(
          store.rollbackTo({
            targetVersionId: F.SEED_VERSION_ID,
            expectedGeneration: 1,
            idempotencyKey: F.freshKey(),
          })
        );

        expect(rolledBack.primaryVersionId).toBe(F.SEED_VERSION_ID);
        expect(rolledBack.posture).toEqual({ state: 'stable' });
        expect(rolledBack.generation).toBe(2);

        // Nothing was mutated, deleted or relabelled — only appended.
        const versionsAfter = await store.listVersions();
        const transitionsAfter = await store.listTransitions();
        expect(canonicalHash(versionsAfter)).toBe(canonicalHash(versionsBefore));
        expect(transitionsAfter).toHaveLength(transitionsBefore.length + 1);
        expect(canonicalHash(transitionsAfter.slice(0, transitionsBefore.length))).toBe(
          canonicalHash(transitionsBefore)
        );

        const appended = transitionsAfter[transitionsAfter.length - 1];
        expect(appended).toMatchObject({
          command: 'rollback',
          fromPrimaryVersionId: candidate.id,
          toPrimaryVersionId: F.SEED_VERSION_ID,
          fromGeneration: 1,
          toGeneration: 2,
        });
      });

      it("returns 'conflict' on a stale generation and changes nothing", async () => {
        const before = await census(store);
        const result = await failure(
          store.rollbackTo({
            targetVersionId: F.SEED_VERSION_ID,
            expectedGeneration: 99,
            idempotencyKey: F.freshKey(),
          })
        );
        expect(result.code).toBe('conflict');
        expect(await census(store)).toEqual(before);
      });
    });

    // ── revocation ───────────────────────────────────────────────────────────

    describe('revokeFact', () => {
      it('CAS-es on the overlay generation and bumps it', async () => {
        const fact = F.makeApprovedFact({ key: 'shipping.international', revision: 1 });
        await ok(store.insertFactRevision(fact));

        const overlay = await ok(
          store.revokeFact({
            factId: fact.id,
            expectedOverlayGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        );
        expect(overlay.generation).toBe(1);
        expect(overlay.revokedFactIds).toEqual([fact.id]);

        const before = await census(store);
        const stale = await failure(
          store.revokeFact({
            factId: fact.id,
            expectedOverlayGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        );
        expect(stale.code).toBe('conflict');
        expect(await census(store)).toEqual(before);
      });
    });

    // ── clusters ─────────────────────────────────────────────────────────────

    describe('setClusterStatus', () => {
      it('changes only the status — identity and membership are untouched', async () => {
        const run = F.makeAnalysisRun({ id: 'anr_1' });
        const cluster = F.makeCluster({ id: 'clu_1', analysisRunId: 'anr_1' });
        await ok(store.saveAnalysis(run, [cluster]));

        const updated = await ok(store.setClusterStatus(cluster.id, 'patched'));
        expect(updated.status).toBe('patched');
        expect(updated.memberGapIds).toEqual(cluster.memberGapIds);
        expect(updated.label).toBe(cluster.label);
        expect(updated.analysisRunId).toBe(cluster.analysisRunId);
        expect(canonicalHash({ ...updated, status: cluster.status })).toBe(canonicalHash(cluster));
      });

      it("returns 'not_found' for an unknown cluster and writes nothing", async () => {
        const before = await census(store);
        const result = await failure(
          store.setClusterStatus(F.makeCluster({ id: 'clu_ghost', analysisRunId: 'anr_x' }).id, 'dismissed')
        );
        expect(result.code).toBe('not_found');
        expect(await census(store)).toEqual(before);
      });
    });

    // ── audit ────────────────────────────────────────────────────────────────

    describe('audit', () => {
      it('writes exactly one AuditEvent per committed mutation', async () => {
        expect(await store.listAudit()).toHaveLength(0);

        const fact = F.makeApprovedFact({ key: 'shipping.international', revision: 1 });
        await ok(store.insertFactRevision(fact)); // 1
        await ok(store.insertVersion(F.makeVersion({ id: 'ver_a', createdAt: F.at(10) }))); // 2
        await ok(store.startConversation(F.makeConversation({ id: 'cnv_1' }))); // 3
        await ok(
          store.recordChatTurn({
            conversationId: F.makeConversation({ id: 'cnv_1' }).id,
            shopperText: F.UNANSWERABLE_QUESTION,
            idempotencyKey: F.freshKey(),
          })
        ); // 4
        const patch = await ok(
          store.createPatch(
            F.makePatch({ id: 'pat_1', clusterId: 'clu_1', baseVersionId: F.SEED_VERSION_ID })
          )
        ); // 5
        await ok(
          store.updatePatch({
            patchId: patch.id,
            expectedRevision: 0,
            mutate: (p) => ({ ...p, status: 'ready_for_eval' }),
          })
        ); // 6
        await ok(
          store.previewCandidate({
            candidateVersionId: versionId('ver_a'),
            expectedGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        ); // 7
        await ok(
          store.revokeFact({
            factId: fact.id,
            expectedOverlayGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        ); // 8
        await ok(
          store.saveAnalysis(F.makeAnalysisRun({ id: 'anr_1' }), [
            F.makeCluster({ id: 'clu_1', analysisRunId: 'anr_1' }),
          ])
        ); // 9
        await ok(store.setClusterStatus(F.makeCluster({ id: 'clu_1', analysisRunId: 'anr_1' }).id, 'patched')); // 10

        const audit = await store.listAudit();
        expect(audit).toHaveLength(10);
        expect(new Set(audit.map((e) => e.id)).size).toBe(10);
        expect(audit.every((e) => e.actor === F.ACTOR.id)).toBe(true);
        expect(audit.every((e) => e.workspaceId === F.WORKSPACE_ID)).toBe(true);
      });

      it('writes NO audit event and makes NO domain change for a rejected command', async () => {
        const { candidate, patch, run, generation } = await setupPromotable(store);
        const before = await census(store);
        const auditBefore = await store.listAudit();

        await failure(store.insertVersion(candidate)); // immutable
        await failure(
          store.updatePatch({ patchId: patch.id, expectedRevision: 99, mutate: (p) => p })
        ); // conflict
        await failure(
          store.promoteCandidate({
            candidateVersionId: candidate.id,
            expectedGeneration: generation + 5,
            idempotencyKey: F.freshKey(),
            patchId: patch.id,
            evalRunId: run.id,
          })
        ); // conflict
        await failure(
          store.revokeFact({
            factId: F.makeApprovedFact({ key: 'nope.nothing', revision: 1 }).id,
            expectedOverlayGeneration: 0,
            idempotencyKey: F.freshKey(),
          })
        ); // not_found

        expect(await store.listAudit()).toEqual(auditBefore);
        expect(await census(store)).toEqual(before);
      });
    });

    // ── suites ───────────────────────────────────────────────────────────────

    describe('eval suites', () => {
      it('publishes suite versions insert-only and advances currentVersionId', async () => {
        const v1 = F.makeSuiteVersion({ id: 'sv_1', suiteId: 'ste_1', revision: 1 });
        await ok(store.publishSuiteVersion(v1));
        expect((await store.listSuites())[0].currentVersionId).toBe(v1.id);

        const v2 = F.makeSuiteVersion({ id: 'sv_2', suiteId: 'ste_1', revision: 2 });
        await ok(store.publishSuiteVersion(v2));
        expect((await store.listSuites())[0].currentVersionId).toBe(v2.id);
        expect(await store.listSuiteVersions(v1.suiteId)).toHaveLength(2);

        expect((await failure(store.publishSuiteVersion(v1))).code).toBe('immutable');
      });
    });
  });
}
