/**
 * THE SEAM, WITHOUT REACT.
 *
 * Everything that turns a user's intent into store writes lives here: the actions of
 * `WorkspaceActions`, the selectors of `WorkspaceSelectors`, the snapshot loader they read
 * from, and the bootstrap/resume decision. `provider.tsx` is now only React — state, effects
 * and status — delegating to this file.
 *
 * ── WHY THIS FILE EXISTS ─────────────────────────────────────────────────────
 *
 * It used to all live inside a component closure, which made it unreachable from a test: the
 * only way to drive `promote()` was to render the app. So the end-to-end proof
 * (tests/story.test.ts) drove the CORE directly and skipped the wiring entirely — and the
 * wiring is where a real bug was found (the provider handed the eval runner the BASE search
 * index, so a candidate was graded against the base corpus and the gate reported "no
 * regressions" for behaviour it had never executed). A layer nothing can call is a layer
 * nothing can check. `tests/wiring/loop.test.ts` now drives this file, over a real
 * IndexedDB store, through the whole loop.
 *
 * ── THE FOUR DECISIONS, unchanged from the provider that used to hold them ───
 *
 * 1. RE-READ, DON'T PATCH. Every mutation is followed by a full re-read of the store. The
 *    corpus is ~55 conversations in local IndexedDB, so a complete snapshot costs a few
 *    milliseconds; a surgical client-side patch would cost a whole class of "the UI thinks
 *    the generation is 4 but the store says 5" bugs. Correctness is cheaper here.
 *
 * 2. NO THROWING. Every action returns `OpResult`. A conflict is a RESULT, not an exception:
 *    the entire safety argument is that a promotion whose preconditions moved returns a
 *    report instead of proceeding, and a UI that swallows that has thrown the argument away.
 *    Unexpected exceptions are caught at this boundary and converted to `{ok:false}` too.
 *
 * 3. PATCH REVISIONS ARE LOAD-BEARING, so this layer edits a patch as LITTLE as possible.
 *    `updatePatch` bumps `Patch.revision`, and preflight check 8 requires the candidate to
 *    have been compiled from the patch's CURRENT revision while check 11 requires an approval
 *    signing it. So after `compileCandidate` sets the candidate, `runEval` and `approvePatch`
 *    write NOTHING to the patch — an innocent-looking "status: evaluated" write would bump
 *    the revision and permanently un-promotable the patch it was trying to describe.
 *    Consequently `Patch.status` stops at 'ready_for_eval' until promotion, and "evaluated" /
 *    "approved" are DERIVED by surfaces from `select.latestEvalForPatch(id)` and
 *    `data.approvals[id]`.
 *
 * 4. THE ACTOR IS A ROLE, AND ROLES GATE. `can()` is a pure lookup from the actor's role.
 *    It is a UI courtesy — the store, not this file, is the authority on what is allowed.
 *    The actor is taken from `store.context`, never passed separately: the store stamps every
 *    audit row with it, and two sources for one identity is how audit logs start lying.
 */

import { canonicalHash } from '@/core/hash';
import { DEFAULT_GAP_ANALYSIS_CONFIG, runAnalysis as coreRunAnalysis } from '@/core/gaps';
import {
  IdFactory,
  conversationId as makeConversationId,
  evalRunId as makeEvalRunId,
  factId as makeFactId,
  idempotencyKey as makeIdempotencyKey,
  iso,
} from '@/core/ids';
import {
  compileCandidate as coreCompileCandidate,
  draftPatchFromCluster,
  markFactUnknown as coreMarkFactUnknown,
  materializeFacts,
  previewPreflight,
  provideFact as coreProvideFact,
} from '@/core/patches';
import { runEval as coreRunEval } from '@/core/evals';
import { buildSearchIndex, runTurn, type SearchIndex } from '@/core/runtime';
import type { Seed } from '@/core/seed';
import type {
  Actor,
  BrainVersion,
  Bps,
  Capability,
  ClusterId,
  Conversation,
  ConversationId,
  ConversationState,
  DemoWorkspaceStore,
  EvalRun,
  EvalRunId,
  FactKey,
  Message,
  OpErrorCode,
  OpResult,
  Patch,
  PatchApproval,
  PatchId,
  PolicyFact,
  PolicyTask,
  PreflightReport,
  RuntimeSnapshotRef,
  VersionId,
} from '@/core/types';
import { deriveConversationState, roleCan } from '@/store/semantics';
import {
  bootstrapWorkspace,
  describeBootstrapFailures,
  inspectCorpus,
  type BootstrapProgress,
  type BootstrapReport,
} from './bootstrap';
import type {
  ChatResult,
  WorkspaceActions,
  WorkspaceSelectors,
  WorkspaceSnapshot,
  WorkspaceStatus,
} from './contract';

// ═══════════════════════════ RBAC ═══════════════════════════

/**
 * ONE definition, and it is the store's. The store enforces the same table inside every
 * mutating planner — before the idempotency lookup, so a forbidden call cannot even spend a
 * key — which makes it the authority. The check this file performs before dispatching is a
 * UI courtesy: it produces a specific, readable refusal instead of a generic one, and it
 * lets `can()` disable a control the user could not have used anyway.
 *
 * This used to be a second copy living in provider.tsx. Two tables that can drift apart is a
 * permission bug with a delay fuse, so the copy is gone and this re-export is the only path.
 */
export { ROLE_CAPABILITIES, roleCan } from '@/store/semantics';

// ═══════════════════════════ the clock ═══════════════════════════

/**
 * A movable clock. The store is constructed with it, and bootstrap drives it backwards so the
 * replayed corpus carries the timestamps its scripts claim rather than all landing on today.
 * Everything else reads `now()`, which is wall time once `release()` has been called — so a
 * test can pin the whole controller to a fixed instant and get deterministic ids and
 * timestamps out of it.
 */
export interface WorkspaceClock {
  now(): number;
  nowIso(): string;
  /** Pin the clock to a specific instant (used while replaying the seed corpus). */
  set(epochMs: number): void;
  /** Return to the underlying source of time. */
  release(): void;
}

export function createWorkspaceClock(source: () => number = Date.now): WorkspaceClock {
  let pinned: number | null = null;
  const now = () => pinned ?? source();
  return {
    now,
    nowIso: () => new Date(now()).toISOString(),
    set: (epochMs: number) => {
      pinned = epochMs;
    },
    release: () => {
      pinned = null;
    },
  };
}

// ═══════════════════════════ reading a snapshot ═══════════════════════════

/** Messages are not on `WorkspaceSnapshot`, so they are cached alongside it for selectors. */
export type MessageIndex = ReadonlyMap<string, Message[]>;

export interface LoadedWorkspace {
  snapshot: WorkspaceSnapshot;
  messages: MessageIndex;
}

export async function loadWorkspace(store: DemoWorkspaceStore): Promise<LoadedWorkspace> {
  const actor = store.context.actor;

  const [
    workspace,
    bot,
    facts,
    sources,
    policyTasks,
    overlay,
    versions,
    deployment,
    transitions,
    conversations,
    botRuns,
    gaps,
    analysisRuns,
    clusters,
    patches,
    suites,
    evalRuns,
    audit,
    usage,
  ] = await Promise.all([
    store.getWorkspace(),
    store.getBot(),
    store.listFacts(),
    store.listSources(),
    store.listPolicyTasks(),
    store.getOverlay(),
    store.listVersions(),
    store.getDeployment(),
    store.listTransitions(),
    store.listConversations(),
    store.listBotRuns(),
    store.listGapEvents(),
    store.listAnalysisRuns(),
    store.listClusters(),
    store.listPatches(),
    store.listSuites(),
    store.listEvalRuns(),
    store.listAudit(),
    store.listUsage(),
  ]);

  const [suiteVersionLists, approvalLists, messageLists] = await Promise.all([
    Promise.all(suites.map((s) => store.listSuiteVersions(s.id))),
    Promise.all(patches.map((p) => store.listApprovals(p.id))),
    Promise.all(conversations.map((c) => store.listMessages(c.id))),
  ]);

  const approvals: Record<string, PatchApproval[]> = {};
  patches.forEach((p, i) => {
    approvals[p.id] = approvalLists[i];
  });

  const messages = new Map<string, Message[]>();
  conversations.forEach((c, i) => {
    messages.set(c.id, messageLists[i]);
  });

  // The catalog is not a store table: products live INSIDE an immutable manifest, because a
  // price the bot quoted must be the price that was compiled, not whatever is current. So the
  // snapshot exposes the deployed version's embedded catalog.
  const primary = versions.find((v) => v.id === deployment.primaryVersionId) ?? null;

  const snapshot: WorkspaceSnapshot = {
    workspace,
    bot,
    actor,

    facts,
    sources,
    policyTasks,
    products: primary ? [...primary.manifest.products] : [],
    overlay,

    versions,
    deployment,
    transitions,

    conversations,
    botRuns,

    gaps,
    analysisRuns,
    clusters,

    patches,
    approvals,

    suites,
    suiteVersions: suiteVersionLists.flat(),
    evalRuns,

    audit,
    usage: usage.map((u) => ({
      eventType: u.eventType,
      quantity: u.quantity,
      occurredAt: u.occurredAt,
    })),
  };

  return { snapshot, messages };
}

// ═══════════════════════════ result helpers ═══════════════════════════

/**
 * Returns the FAILURE branch, not the union. Widening to `OpResult<T>` here would force
 * every caller to re-narrow before reading `code`/`message`, on a value we just built and
 * already know is a failure.
 */
type OpFailure = Extract<OpResult<never>, { ok: false }>;

export function failure(code: OpErrorCode, message: string, detail?: unknown): OpFailure {
  return detail === undefined
    ? { ok: false, code, message }
    : { ok: false, code, message, detail };
}

export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Deterministic per LOGICAL operation: the same intent replays, a different one collides. */
function idempotencyFor(command: string, payload: unknown) {
  return makeIdempotencyKey(`${command}:${canonicalHash(payload)}`);
}

/** The frozen resolution rule, restated for the one place this file needs it. */
function resolveApproved(
  facts: readonly PolicyFact[],
  key: FactKey,
  at: string
): PolicyFact | null {
  const t = Date.parse(at);
  let best: PolicyFact | null = null;
  for (const f of facts) {
    if (f.key !== key || f.status !== 'approved') continue;
    if (!(Date.parse(f.effectiveFrom) <= t)) continue;
    if (f.effectiveTo !== null && !(t < Date.parse(f.effectiveTo))) continue;
    if (best === null || f.revision > best.revision) best = f;
  }
  return best;
}

// ═══════════════════════════ selectors ═══════════════════════════

/**
 * Selectors read through a getter rather than closing over a snapshot, so the SAME code
 * serves both the controller's live view (which follows every reload) and React's
 * memoized view (which is pinned to the snapshot it rendered).
 */
export function createSelectors(
  get: () => LoadedWorkspace | null,
  actor: Actor
): WorkspaceSelectors {
  const snapshot = () => get()?.snapshot ?? null;

  return {
    conversationMessages(id: ConversationId): Message[] {
      return get()?.messages.get(id) ?? [];
    },

    conversationState(id: ConversationId): ConversationState {
      // Folded from the run log rather than stored, so it can never disagree with it.
      return deriveConversationState(
        (snapshot()?.botRuns ?? []).filter((r) => r.conversationId === id)
      );
    },

    runsForConversation(id: ConversationId) {
      return (snapshot()?.botRuns ?? []).filter((r) => r.conversationId === id);
    },

    gapsForCluster(id: ClusterId) {
      const data = snapshot();
      const cluster = data?.clusters.find((c) => c.id === id);
      if (!cluster) return [];
      const members = new Set<string>(cluster.memberGapIds);
      return (data?.gaps ?? []).filter((g) => members.has(g.id));
    },

    latestEvalForPatch(id: PatchId) {
      const runs = (snapshot()?.evalRuns ?? []).filter((r) => r.patchId === id);
      return runs.length === 0 ? null : runs[runs.length - 1];
    },

    versionById(id: VersionId) {
      return snapshot()?.versions.find((v) => v.id === id) ?? null;
    },

    /**
     * ADVISORY PREVIEW ONLY — never permission. The authoritative check runs inside the
     * store's promotion transaction (`planPromoteCandidate`), which is the only place a
     * concurrent revocation cannot race between the check and the compare-and-swap. Use
     * this to explain and to enable a button; always call `promote` and always prefer the
     * report the store returns on failure over this one.
     *
     * Every input the store's version reads must be passed here too. The two agreeing is the
     * entire point of the preview, and a preview missing an input shows a permanently failed
     * check the authoritative one passes — which trains people to ignore it.
     */
    preflightForPatch(id: PatchId): PreflightReport | null {
      const data = snapshot();
      if (!data) return null;
      const patch = data.patches.find((p) => p.id === id) ?? null;
      if (!patch) return null;
      const runs = data.evalRuns.filter((r) => r.patchId === id);
      const latest = runs.length === 0 ? null : runs[runs.length - 1];
      return previewPreflight({
        deployment: data.deployment,
        patch,
        // A null candidate or a missing run is not an error here — it surfaces as the
        // corresponding failed check, which is exactly what the merchant needs to read.
        candidateVersionId: patch.candidateVersionId ?? ('' as VersionId),
        versions: data.versions,
        evalRunId: latest ? latest.id : ('' as EvalRunId),
        evalRuns: data.evalRuns,
        approvals: data.approvals[id] ?? [],
        facts: data.facts,
        overlay: data.overlay,
        workspaceId: data.workspace.id,
        botId: data.bot.id,
        // Required, not optional in spirit: without the suites the mirror cannot tell whether
        // the run was judged against the standard in force today, and it fails that check
        // rather than skipping it — which would have shown the merchant a red preflight for a
        // promotion the store would have allowed.
        suites: data.suites,
      });
    },

    can(capability: Capability): boolean {
      return roleCan(actor.role, capability);
    },
  };
}

// ═══════════════════════════ the controller ═══════════════════════════

/**
 * Where the controller reports things React needs to render but the domain does not care
 * about. Every callback is optional; a headless caller supplies none.
 */
export interface WorkspaceObserver {
  /** True while any mutation is in flight. */
  onBusyChange?(busy: boolean): void;
  /** The most recent failed OpResult, or null after a success. */
  onError?(error: { code: string; message: string } | null): void;
  /** A fresh snapshot, after initialize and after every mutation. */
  onSnapshot?(loaded: LoadedWorkspace): void;
  /** Seeding progress and terminal phases, for the status gate. */
  onStatus?(status: WorkspaceStatus): void;
}

export interface WorkspaceControllerInput {
  store: DemoWorkspaceStore;
  seed: Seed;
  ids: IdFactory;
  clock: WorkspaceClock;
  observer?: WorkspaceObserver;
}

export type InitializeResult =
  | { ok: true; loaded: LoadedWorkspace; seeded: boolean }
  | { ok: false; message: string; report: BootstrapReport | null };

export interface WorkspaceController {
  readonly actor: Actor;
  readonly actions: WorkspaceActions;
  /** Reads the controller's most recently loaded snapshot. */
  readonly select: WorkspaceSelectors;
  /** Pure selectors over an arbitrary snapshot — what React memoizes against its own state. */
  selectorsFor(loaded: LoadedWorkspace | null): WorkspaceSelectors;
  /** Seeds if the corpus is absent or incomplete, then loads. Never throws. */
  initialize(): Promise<InitializeResult>;
  /** Re-reads the whole workspace. */
  load(): Promise<LoadedWorkspace>;
  latest(): LoadedWorkspace | null;
  can(capability: Capability): boolean;
}

export function createWorkspaceController(
  input: WorkspaceControllerInput
): WorkspaceController {
  const { store, seed, ids, clock } = input;
  const observer = input.observer ?? {};
  const actor = store.context.actor;

  let loaded: LoadedWorkspace | null = null;
  const indexes = new Map<string, SearchIndex>();

  /** Memoized per compiled version. An index is a pure function of its manifest. */
  const indexFor = (version: BrainVersion): SearchIndex => {
    const cached = indexes.get(version.id);
    if (cached) return cached;
    const built = buildSearchIndex(version.manifest);
    indexes.set(version.id, built);
    return built;
  };

  const nowIso = () => iso(clock.nowIso());
  const nowMs = () => clock.now();

  const load = async (): Promise<LoadedWorkspace> => {
    const next = await loadWorkspace(store);
    loaded = next;
    observer.onSnapshot?.(next);
    return next;
  };

  /**
   * The single place a mutation can fail. Nothing below throws at a surface: an exception
   * from core (a compiler that refuses, a template that does not exist) is a failed
   * operation, and a failed operation is something the UI must be able to render.
   */
  async function withOp<T>(
    capability: Capability | null,
    run: () => Promise<OpResult<T>>
  ): Promise<OpResult<T>> {
    if (capability && !roleCan(actor.role, capability)) {
      const result = failure(
        'forbidden',
        `${actor.displayName} (${actor.role.replace(/_/g, ' ')}) does not have the '${capability}' capability.`
      );
      observer.onError?.({ code: result.code, message: result.message });
      return result;
    }

    observer.onBusyChange?.(true);
    try {
      const result = await run();
      // Re-read either way: a conflict means the world moved, and the UI should see where to.
      await load();
      if (result.ok) observer.onError?.(null);
      else observer.onError?.({ code: result.code, message: result.message });
      return result;
    } catch (error) {
      const result = failure('invalid', describeError(error));
      observer.onError?.({ code: result.code, message: result.message });
      return result;
    } finally {
      observer.onBusyChange?.(false);
    }
  }

  const openConversation = async (previewCandidate: boolean): Promise<OpResult<Conversation>> => {
    const deployment = await store.getDeployment();
    const candidate =
      deployment.posture.state === 'stable' ? null : deployment.posture.candidateVersionId;
    const assignedVersionId =
      previewCandidate && candidate ? candidate : deployment.primaryVersionId;

    const id = makeConversationId(ids.next('cnv'));
    return store.startConversation({
      id,
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      externalId: String(id),
      source: 'demo_playground',
      // Live because it happened here, now — not part of the labelled scenario corpus.
      dataOrigin: 'live',
      assignedVersionId,
      startedAt: nowIso(),
      endedAt: null,
    });
  };

  const actions: WorkspaceActions = {
    async sendChat(input): Promise<OpResult<ChatResult>> {
      return withOp<ChatResult>('chat.send', async () => {
        let conversationId = input.conversationId;
        if (conversationId === null) {
          const opened = await openConversation(false);
          if (!opened.ok) return opened;
          conversationId = opened.value.id;
        }

        const conversation = await store.getConversation(conversationId);
        if (!conversation) {
          return failure('not_found', `Conversation ${conversationId} no longer exists.`);
        }
        const version = await store.getVersion(conversation.assignedVersionId);
        if (!version) {
          return failure(
            'not_found',
            `The version this conversation is pinned to (${conversation.assignedVersionId}) is missing.`
          );
        }

        const [overlay, priorMessages, stateBefore] = await Promise.all([
          store.getOverlay(),
          store.listMessages(conversationId),
          store.getConversationState(conversationId),
        ]);

        const { frame, stateAfter } = runTurn(
          {
            manifest: version.manifest,
            overlay,
            stateBefore,
            shopperMessage: input.text,
            history: priorMessages.map((m) => ({ role: m.role, text: m.text })),
          },
          { index: indexFor(version) }
        );

        const snapshot: RuntimeSnapshotRef = {
          versionId: version.id,
          manifestHash: version.manifestHash,
          overlayGeneration: overlay.generation,
        };

        const recorded = await store.recordChatTurn({
          conversationId,
          shopperText: input.text,
          frame,
          snapshot,
          stateAfter,
          idempotencyKey: idempotencyFor('chat', {
            conversationId,
            sequence: stateBefore.turnNumber + 1,
            text: input.text,
          }),
        });
        if (!recorded.ok) return recorded;

        return {
          ok: true,
          value: {
            frame,
            messages: recorded.value.messages,
            gapCreated: recorded.value.gap !== null,
          },
        };
      });
    },

    async startConversation(opts): Promise<OpResult<Conversation>> {
      return withOp('chat.send', () => openConversation(opts?.previewCandidate === true));
    },

    async runAnalysis() {
      return withOp('patch.draft', async () => {
        const gaps = await store.listGapEvents();
        // A NEW run every time. Membership is frozen the moment it is written, so a later
        // re-clustering can never rewrite what an earlier patch cited as its evidence.
        const result = coreRunAnalysis(gaps, DEFAULT_GAP_ANALYSIS_CONFIG, ids, nowMs, {
          workspaceId: seed.workspace.id,
          botId: seed.bot.id,
        });
        return store.saveAnalysis(result.run, result.clusters);
      });
    },

    async dismissCluster(id: ClusterId) {
      return withOp('patch.draft', () => store.setClusterStatus(id, 'dismissed'));
    },

    async draftPatch(clusterId: ClusterId) {
      return withOp<Patch>('patch.draft', async () => {
        const clusters = await store.listClusters();
        const cluster = clusters.find((c) => c.id === clusterId);
        if (!cluster) return failure('not_found', `Cluster ${clusterId} not found.`);

        const deployment = await store.getDeployment();
        const baseVersion = await store.getVersion(deployment.primaryVersionId);
        if (!baseVersion) return failure('not_found', 'The deployed version is missing.');

        const gaps = await store.listGapEvents();
        // Throws when no reviewed template overlaps the cluster — proposing an unrelated
        // template is worse than proposing nothing, so that becomes a rendered refusal.
        const patch = draftPatchFromCluster(
          cluster,
          gaps,
          baseVersion.manifest.templates,
          {
            botId: seed.bot.id,
            baseVersionId: baseVersion.id,
            observedGeneration: deployment.generation,
            actor,
          },
          nowMs,
          ids
        );
        return store.createPatch(patch);
      });
    },

    async provideFact(input) {
      return withOp<Patch>('fact.attest', async () => {
        const patch = await store.getPatch(input.patchId);
        if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);
        const baseVersion = await store.getVersion(patch.baseVersionId);
        if (!baseVersion) return failure('not_found', 'The patch’s base version is missing.');
        const template = baseVersion.manifest.templates.find(
          (t) => t.id === patch.proposedArticle.templateId
        );
        if (!template) {
          return failure(
            'not_found',
            `Template ${patch.proposedArticle.templateId} is not a reviewed template of the base version.`
          );
        }

        const provided = coreProvideFact(patch, input.key, input.value, input.provenance, template);
        if (!provided.ok) return provided;

        const saved = await store.updatePatch({
          patchId: patch.id,
          expectedRevision: patch.revision,
          mutate: () => provided.value,
        });
        if (!saved.ok) return saved;

        /**
         * Close the question this answers.
         *
         * Choosing "I don't know yet" opens a PolicyTask — that is the whole point of making
         * UNKNOWN a first-class outcome. Nothing was ever closing it again, so a merchant who
         * came back and authorized the value still saw the task sitting open, which reads as
         * "the product did not notice you did the thing it asked for".
         *
         * `resolvedFactId` stays null here on purpose: no PolicyFact exists yet. The answer
         * lives on the patch until `compileCandidate` materializes it, and claiming a fact id
         * that has not been minted would be a worse lie than leaving it empty.
         */
        const open = (await store.listPolicyTasks()).filter(
          (t) => t.status === 'open' && t.factKey === input.key && t.raisedByPatchId === patch.id
        );
        for (const task of open) {
          // Deliberately not fatal, and deliberately not reported as failure: the answer IS
          // recorded, and the patch — not the task — is what gates promotion. Reporting
          // failure here would tell the merchant their authorization did not take, which
          // would be false. A task that fails to close simply stays open and visible, which
          // is the honest degradation.
          await store.upsertPolicyTask({ ...task, status: 'answered' });
        }
        return saved;
      });
    },

    /**
     * Valid from EITHER state — see the contract. `markFactUnknown` in core retracts a
     * provided value first, so the UI's "Withdraw — I don't know yet" is reachable; the
     * previous implementation called `openPolicyTask` directly, which refuses a provided
     * input, so the control could only ever return `invalid`.
     */
    async markFactUnknown(input) {
      return withOp<Patch>('fact.attest', async () => {
        const patch = await store.getPatch(input.patchId);
        if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);

        // Reuse the task this patch already raised for this key, if it is still open, so
        // toggling provide/withdraw does not accumulate duplicate tasks for one question.
        const tasks = await store.listPolicyTasks();
        const existing: PolicyTask | null =
          tasks.find(
            (t) => t.status === 'open' && t.factKey === input.key && t.raisedByPatchId === patch.id
          ) ?? null;

        const opened = coreMarkFactUnknown(patch, input.key, actor.id, nowMs, ids, existing);
        if (!opened.ok) return opened;

        // Task first: a patch input pointing at a task that does not exist would be a
        // dangling reference, whereas a task with no patch pointer is merely orphaned work.
        const task = await store.upsertPolicyTask(opened.value.task);
        if (!task.ok) return task;

        return store.updatePatch({
          patchId: patch.id,
          expectedRevision: patch.revision,
          mutate: () => opened.value.patch,
        });
      });
    },

    async compileCandidate(patchId: PatchId) {
      return withOp<BrainVersion>('patch.draft', async () => {
        const patch = await store.getPatch(patchId);
        if (!patch) return failure('not_found', `Patch ${patchId} not found.`);
        const baseVersion = await store.getVersion(patch.baseVersionId);
        if (!baseVersion) return failure('not_found', 'The patch’s base version is missing.');

        const [existingFacts, overlay] = await Promise.all([
          store.listFacts(),
          store.getOverlay(),
        ]);

        /**
         * ★ ONE INSTANT FOR THE WHOLE COMPILE, not `Date.now()` at each step.
         *
         * The facts materialized below carry `effectiveFrom`, and the compiler then resolves
         * each required key AS OF `at`. Reading the clock twice makes `effectiveFrom` a
         * millisecond or two LATER than `at` — writing to IndexedDB is not instant — and the
         * resolution rule is `effectiveFrom <= at`, so the compiler cannot see the fact that
         * was just approved for it and refuses with "no approved revision effective at …".
         * The failure is intermittent by construction, which is the worst kind: it depends on
         * whether a clock tick lands inside the operation. Pinning one instant removes it.
         */
        const atMs = nowMs();
        const atOnce = () => atMs;
        const at = iso(new Date(atMs).toISOString());

        // Materialize only the values that are not ALREADY the approved answer. Without this
        // guard, compiling twice would mint a second identical revision of every fact and
        // make the ledger read like the merchant changed their mind.
        const needed = patch.factInputs.filter((factInput) => {
          if (factInput.status !== 'provided') return false;
          const current = resolveApproved(existingFacts, factInput.key, at);
          return !current || current.valueHash !== canonicalHash(factInput.value);
        });

        const newFacts = materializeFacts(
          { ...patch, factInputs: needed },
          ids,
          atOnce,
          actor,
          existingFacts
        );
        for (const fact of newFacts) {
          const inserted = await store.insertFactRevision(fact);
          if (!inserted.ok) return inserted;
        }

        const facts = newFacts.length > 0 ? await store.listFacts() : existingFacts;

        // ★ Compile against revision + 1. `updatePatch` below bumps the revision, and
        // preflight demands the candidate was compiled from the patch's CURRENT revision.
        // Compiling against the revision the write will produce is what keeps the two equal.
        const compiled = coreCompileCandidate({
          basePatch: { ...patch, revision: patch.revision + 1 },
          baseVersion,
          facts,
          products: baseVersion.manifest.products,
          ids,
          clock: atOnce,
          actor,
          overlay,
          at,
        });
        if (!compiled.ok) {
          return failure('precondition_failed', compiled.errors.join(' · '), compiled.errors);
        }

        const inserted = await store.insertVersion(compiled.version);
        if (!inserted.ok) return inserted;

        const updated = await store.updatePatch({
          patchId: patch.id,
          expectedRevision: patch.revision,
          mutate: (current) => ({
            ...current,
            candidateVersionId: compiled.version.id,
            status: 'ready_for_eval',
          }),
        });
        if (!updated.ok) return updated;

        return { ok: true, value: compiled.version };
      });
    },

    async runEval(patchId: PatchId) {
      return withOp<EvalRun>('eval.run', async () => {
        const patch = await store.getPatch(patchId);
        if (!patch) return failure('not_found', `Patch ${patchId} not found.`);
        if (!patch.candidateVersionId) {
          return failure(
            'precondition_failed',
            'This patch has no compiled candidate yet — compile it before running the suite.'
          );
        }

        const [baseVersion, candidateVersion, overlay, suites] = await Promise.all([
          store.getVersion(patch.baseVersionId),
          store.getVersion(patch.candidateVersionId),
          store.getOverlay(),
          store.listSuites(),
        ]);
        if (!baseVersion) return failure('not_found', 'The patch’s base version is missing.');
        if (!candidateVersion) return failure('not_found', 'The compiled candidate is missing.');

        const suite = suites[0];
        if (!suite) return failure('not_found', 'No eval suite has been published.');
        const suiteVersion = await store.getSuiteVersion(suite.currentVersionId);
        if (!suiteVersion) return failure('not_found', 'The suite’s current version is missing.');

        const run = coreRunEval({
          id: makeEvalRunId(ids.next('evl')),
          workspaceId: seed.workspace.id,
          botId: seed.bot.id,
          base: {
            versionId: baseVersion.id,
            manifest: baseVersion.manifest,
            overlay,
            manifestHash: baseVersion.manifestHash,
          },
          candidate: {
            versionId: candidateVersion.id,
            manifest: candidateVersion.manifest,
            overlay,
            manifestHash: candidateVersion.manifestHash,
          },
          suiteVersion,
          patchId: patch.id,
          patchRevision: patch.revision,
          createdAt: nowIso(),
          /**
           * NO SHARED INDEX. `runEval` passes one options object to BOTH variants, so
           * supplying `indexFor(baseVersion)` here made the candidate retrieve against the
           * BASE corpus — an article the patch adds could never be found while evaluating
           * the patch. The run would report "unchanged, no regressions" for behaviour it had
           * not tested, and that clean result is exactly what unlocks approval and promotion.
           *
           * Each variant now builds its own index from its own manifest. Indexing a
           * ~12-article corpus twice is trivially cheap; an eval that silently skips the
           * change it is meant to verify is not. tests/wiring/loop.test.ts asserts the
           * candidate run actually retrieved the candidate-only article.
           */
        });

        // NOTE: the patch is deliberately NOT written here. See the header — a status write
        // would bump the revision and orphan the candidate this run just evaluated.
        return store.insertEvalRun(run);
      });
    },

    async approvePatch(input) {
      return withOp<PatchApproval>('patch.approve', async () => {
        const patch = await store.getPatch(input.patchId);
        if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);
        if (!patch.candidateVersionId) {
          return failure('precondition_failed', 'This patch has no compiled candidate to approve.');
        }
        const [candidate, evalRuns] = await Promise.all([
          store.getVersion(patch.candidateVersionId),
          store.listEvalRuns(),
        ]);
        if (!candidate) return failure('not_found', 'The compiled candidate is missing.');
        const evalRun = evalRuns.find((r) => r.id === input.evalRunId);
        if (!evalRun) return failure('not_found', `Eval run ${input.evalRunId} not found.`);
        if (evalRun.summary.regressedScenarioIds.length > 0) {
          return failure(
            'blocked_by_regression',
            `That run regressed ${evalRun.summary.regressedScenarioIds.length} scenario(s). ` +
              'A regression is not overridable — fix the patch and re-run the suite.'
          );
        }

        // Deterministic id: approving the same (patch revision, eval run) twice is the same
        // logical act, and the store refuses to rewrite signed evidence under one id.
        const approval: PatchApproval = {
          id: `apv_${canonicalHash({ patchId: patch.id, revision: patch.revision, evalRunId: evalRun.id }).slice(0, 16)}`,
          workspaceId: seed.workspace.id,
          patchId: patch.id,
          patchRevision: patch.revision,
          behaviorHash: patch.behaviorHash,
          candidateVersionId: candidate.id,
          candidateManifestHash: candidate.manifestHash,
          evalRunId: evalRun.id,
          evalSummaryHash: evalRun.summaryHash,
          decision: 'approved',
          actor: actor.id,
          comment: input.comment,
          createdAt: nowIso(),
        };
        // As with runEval: no patch write. The approval signs the revision; bumping it here
        // would invalidate the very signature being recorded.
        return store.putApproval(approval);
      });
    },

    async previewCandidate(versionId: VersionId) {
      return withOp('deployment.preview', async () => {
        const deployment = await store.getDeployment();
        return store.previewCandidate({
          candidateVersionId: versionId,
          expectedGeneration: deployment.generation,
          idempotencyKey: idempotencyFor('preview', {
            versionId,
            generation: deployment.generation,
          }),
        });
      });
    },

    async stageCandidate(input: { versionId: VersionId; canaryBps: Bps }) {
      return withOp('deployment.stage', async () => {
        const deployment = await store.getDeployment();
        return store.stageCandidate({
          candidateVersionId: input.versionId,
          canaryBps: input.canaryBps,
          expectedGeneration: deployment.generation,
          idempotencyKey: idempotencyFor('stage', {
            versionId: input.versionId,
            canaryBps: input.canaryBps,
            generation: deployment.generation,
          }),
        });
      });
    },

    async promote(input: { patchId: PatchId; evalRunId: EvalRunId }) {
      return withOp('deployment.promote', async () => {
        const patch = await store.getPatch(input.patchId);
        if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);
        if (!patch.candidateVersionId) {
          return failure('precondition_failed', 'This patch has no compiled candidate to promote.');
        }
        const deployment = await store.getDeployment();

        const promoted = await store.promoteCandidate({
          candidateVersionId: patch.candidateVersionId,
          expectedGeneration: deployment.generation,
          patchId: patch.id,
          evalRunId: input.evalRunId,
          idempotencyKey: idempotencyFor('promote', {
            patchId: patch.id,
            evalRunId: input.evalRunId,
            candidateVersionId: patch.candidateVersionId,
            generation: deployment.generation,
          }),
        });
        if (!promoted.ok) {
          const report = promoted.detail as PreflightReport | undefined;
          const failed = report?.checks?.find((c) => !c.passed);
          return failure(
            promoted.code,
            failed ? `Preflight failed at '${failed.name}': ${failed.detail}` : promoted.message,
            promoted.detail
          );
        }

        // NOTHING FOLLOWS THE PROMOTION. `promoteCandidate` writes the deployment, the
        // transition, the patch's 'promoted' status and the cluster's 'patched' status in
        // ONE transaction, and returns the rows it wrote. This used to be three calls whose
        // last two OpResults were discarded, so a conflict on either left the deployed
        // version, the patch and the cluster disagreeing while the action reported success —
        // and the fix cannot be "check those results too", because by then the swap has
        // already happened and there is no honest answer to give. Atomicity is the fix.
        // (`promoted.value` carries `patch` and `cluster`; the frozen contract's return type
        // exposes only `deployment` and `preflight`, and the snapshot re-read below picks up
        // both rows regardless.)
        return promoted;
      });
    },

    async rollbackTo(versionId: VersionId) {
      return withOp('deployment.rollback', async () => {
        const deployment = await store.getDeployment();
        return store.rollbackTo({
          targetVersionId: versionId,
          expectedGeneration: deployment.generation,
          idempotencyKey: idempotencyFor('rollback', {
            versionId,
            generation: deployment.generation,
          }),
        });
      });
    },

    async revokeFact(factId: string) {
      return withOp('fact.attest', async () => {
        const overlay = await store.getOverlay();
        return store.revokeFact({
          factId: makeFactId(factId),
          expectedOverlayGeneration: overlay.generation,
          idempotencyKey: idempotencyFor('revoke', {
            factId,
            generation: overlay.generation,
          }),
        });
      });
    },

    async resetDemo(): Promise<void> {
      observer.onBusyChange?.(true);
      observer.onError?.(null);
      try {
        observer.onStatus?.({ phase: 'seeding', detail: 'Clearing the local workspace…' });
        await store.reset();
        const report = await seedCorpus();
        if (!report.ok) {
          observer.onStatus?.({
            phase: 'error',
            message: describeBootstrapFailures(report),
          });
          return;
        }
        await load();
        observer.onStatus?.({ phase: 'ready' });
      } catch (error) {
        observer.onStatus?.({ phase: 'error', message: describeError(error) });
      } finally {
        observer.onBusyChange?.(false);
      }
    },
  };

  /** Replays the seed corpus, reporting progress. The clock is always released afterwards. */
  async function seedCorpus(): Promise<BootstrapReport> {
    try {
      return await bootstrapWorkspace({
        store,
        seed,
        setClock: clock.set,
        onProgress: (progress: BootstrapProgress) => {
          observer.onStatus?.({ phase: 'seeding', detail: progress.detail });
        },
      });
    } finally {
      clock.release();
    }
  }

  const selectorsFor = (current: LoadedWorkspace | null): WorkspaceSelectors =>
    createSelectors(() => current, actor);

  const liveSelectors = createSelectors(() => loaded, actor);

  return {
    actor,
    actions,
    select: liveSelectors,
    selectorsFor,
    load,
    latest: () => loaded,
    can: (capability) => roleCan(actor.role, capability),

    /**
     * Seeds when the corpus is absent OR INCOMPLETE, then verifies it. "Some conversations
     * exist" was the old test, and it passes for a database a closed tab left half-written;
     * see `inspectCorpus`. A bootstrap that failed a write, or that finished but still does
     * not satisfy the completeness check, returns `{ok:false}` here — the provider turns
     * that into `status.phase === 'error'` naming what is missing, because a half-seeded
     * workspace presented as ready silently understates every number on every screen.
     */
    async initialize(): Promise<InitializeResult> {
      try {
        const before = await inspectCorpus(store, seed);
        let report: BootstrapReport | null = null;

        if (!before.complete) {
          observer.onStatus?.({
            phase: 'seeding',
            detail: 'Opening the local workspace database…',
          });
          report = await seedCorpus();
          if (!report.ok) {
            return { ok: false, message: describeBootstrapFailures(report), report };
          }

          const after = await inspectCorpus(store, seed);
          if (!after.complete) {
            return {
              ok: false,
              message:
                'Seeding the local workspace reported success but the corpus is still ' +
                `incomplete: ${after.problems.join('; ')}.`,
              report,
            };
          }
        }

        return { ok: true, loaded: await load(), seeded: report !== null };
      } catch (error) {
        return { ok: false, message: describeError(error), report: null };
      }
    },
  };
}
