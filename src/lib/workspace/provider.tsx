'use client';

/**
 * THE SEAM. One React context implements `WorkspaceContextValue` (see ./contract.ts) over the
 * IndexedDB demo store and the pure functions in `core/`. Every feature surface consumes this
 * hook and nothing else — no surface imports a store adapter, and no surface calls a core
 * command directly. That is what keeps the demo backend and a future Postgres backend
 * interchangeable at exactly one place.
 *
 * ── Four decisions worth knowing before you read the code ────────────────────
 *
 * 1. RE-READ, DON'T PATCH. Every mutation is followed by a full re-read of the store. The
 *    corpus is ~55 conversations in local IndexedDB, so a complete snapshot costs a few
 *    milliseconds; a surgical client-side patch would cost a whole class of "the UI thinks
 *    the generation is 4 but the store says 5" bugs. Correctness is cheaper here.
 *
 * 2. NO THROWING. Every action returns `OpResult`. A conflict is a RESULT, not an exception:
 *    the entire safety argument is that a promotion whose preconditions moved returns a
 *    report instead of proceeding, and a UI that swallows that has thrown the argument away.
 *    Unexpected exceptions are caught at the boundary and converted to `{ok:false}` too.
 *
 * 3. PATCH REVISIONS ARE LOAD-BEARING, so this layer edits a patch as LITTLE as possible.
 *    `updatePatch` bumps `Patch.revision`, and preflight check 8 requires the candidate to
 *    have been compiled from the patch's CURRENT revision while check 11 requires an approval
 *    signing it. So after `compileCandidate` sets the candidate, `runEval` and `approvePatch`
 *    write NOTHING to the patch — an innocent-looking "status: evaluated" write would bump
 *    the revision and permanently un-promotable the patch it was trying to describe.
 *    Consequently `Patch.status` stops at 'ready_for_eval' until promotion, and "evaluated" /
 *    "approved" are DERIVED by surfaces from `select.latestEvalForPatch(id)` and
 *    `data.approvals[id]`. This is a real consequence of the frozen contract, not a shortcut.
 *
 * 4. THE ACTOR IS A ROLE, AND ROLES GATE. `can()` is a pure lookup from the actor's role.
 *    It is a UI courtesy — the store, not this file, is the authority on what is allowed.
 */

import * as React from 'react';
import { canonicalHash } from '@/core/hash';
import { DEFAULT_GAP_ANALYSIS_CONFIG, runAnalysis as coreRunAnalysis } from '@/core/gaps';
import {
  IdFactory,
  conversationId as makeConversationId,
  evalRunId as makeEvalRunId,
  factId as makeFactId,
  idempotencyKey as makeIdempotencyKey,
  iso,
  versionId as makeVersionId,
} from '@/core/ids';
import {
  compileCandidate as coreCompileCandidate,
  draftPatchFromCluster,
  materializeFacts,
  openPolicyTask,
  previewPreflight,
  provideFact as coreProvideFact,
} from '@/core/patches';
import { runEval as coreRunEval } from '@/core/evals';
import { buildSearchIndex, runTurn, type SearchIndex } from '@/core/runtime';
import { ACTORS, ACTOR_IDS, buildSeed, type Seed } from '@/core/seed';
import type {
  Actor,
  ActorId,
  BrainVersion,
  Bps,
  Capability,
  ClusterId,
  Conversation,
  ConversationId,
  ConversationState,
  EvalRun,
  EvalRunId,
  FactKey,
  FactValue,
  Message,
  OpErrorCode,
  OpResult,
  Patch,
  PatchApproval,
  PatchId,
  PolicyFact,
  PreflightReport,
  Provenance,
  Role,
  RuntimeSnapshotRef,
  VersionId,
} from '@/core/types';
import {
  DEFAULT_DATABASE_PREFIX,
  IDB_SCHEMA_VERSION,
  IndexedDbWorkspaceStore,
} from '@/store/indexeddb';
import { deriveConversationState } from '@/store/semantics';
import { bootstrapWorkspace, type BootstrapProgress } from './bootstrap';
import type {
  ChatResult,
  WorkspaceActions,
  WorkspaceContextValue,
  WorkspaceSelectors,
  WorkspaceSnapshot,
  WorkspaceStatus,
} from './contract';

// ═══════════════════════════ RBAC ═══════════════════════════

const ALL_CAPABILITIES: readonly Capability[] = [
  'workspace.read',
  'chat.send',
  'patch.draft',
  'fact.attest',
  'patch.approve',
  'eval.run',
  'deployment.preview',
  'deployment.stage',
  'deployment.promote',
  'deployment.rollback',
  'settings.manage',
];

/**
 * Who may do what. The agency operates the workspace, so shipping lives with the agency; the
 * merchant owns the ANSWERS (fact attestation) and the sign-off. An analyst can investigate
 * and propose but cannot attest a policy fact — they are not the authority for it — and a
 * client viewer can read.
 */
export const ROLE_CAPABILITIES: Record<Role, readonly Capability[]> = {
  agency_owner: ALL_CAPABILITIES,
  agency_admin: ALL_CAPABILITIES,
  analyst: ['workspace.read', 'chat.send', 'patch.draft', 'eval.run', 'deployment.preview'],
  client_admin: [
    'workspace.read',
    'chat.send',
    'patch.draft',
    'fact.attest',
    'patch.approve',
    'eval.run',
    'deployment.preview',
  ],
  client_viewer: ['workspace.read'],
};

export function roleCan(role: Role, capability: Capability): boolean {
  return ROLE_CAPABILITIES[role].includes(capability);
}

/** The actor the demo opens as: the agency admin, who can drive the whole loop end to end. */
export const DEFAULT_ACTOR_ID: ActorId = ACTOR_IDS.agencyAdmin;

/** Every actor the seed ships, one per role — the roster a role switcher would offer. */
export const DEMO_ACTORS: readonly Actor[] = ACTORS;

// ═══════════════════════════ the engine ═══════════════════════════

/**
 * Everything a mutation needs that React state must not own: the live store handle, the id
 * factory, the virtual clock and a memoized search index per compiled version.
 */
interface Engine {
  store: IndexedDbWorkspaceStore;
  seed: Seed;
  ids: IdFactory;
  setClock(epochMs: number): void;
  releaseClock(): void;
  indexFor(version: BrainVersion): SearchIndex;
  now(): string;
}

function createEngine(seed: Seed, actor: Actor): Engine {
  let virtualNow: number | null = null;
  const clock = () => virtualNow ?? Date.now();
  const ids = new IdFactory(clock);
  const indexes = new Map<string, SearchIndex>();

  const store = new IndexedDbWorkspaceStore({
    context: { workspaceId: seed.workspace.id, botId: seed.bot.id, actor },
    seed: { workspace: seed.workspace, bot: seed.bot, primaryVersion: seed.version },
    clock,
    ids,
    // Namespaced per workspace + bot so two demo tenants in one browser cannot share rows,
    // and per schema version so an old tab can never read a new layout.
    databaseName: `${DEFAULT_DATABASE_PREFIX}-${seed.workspace.slug}-${seed.bot.id}-v${IDB_SCHEMA_VERSION}`,
  });

  return {
    store,
    seed,
    ids,
    setClock: (ms) => {
      virtualNow = ms;
    },
    releaseClock: () => {
      virtualNow = null;
    },
    indexFor: (version) => {
      const cached = indexes.get(version.id);
      if (cached) return cached;
      const built = buildSearchIndex(version.manifest);
      indexes.set(version.id, built);
      return built;
    },
    now: () => new Date(clock()).toISOString(),
  };
}

// ═══════════════════════════ reading a snapshot ═══════════════════════════

/** Messages are not on `WorkspaceSnapshot`, so they are cached alongside it for selectors. */
type MessageIndex = ReadonlyMap<string, Message[]>;

interface LoadedWorkspace {
  snapshot: WorkspaceSnapshot;
  messages: MessageIndex;
}

async function loadWorkspace(engine: Engine, actor: Actor): Promise<LoadedWorkspace> {
  const { store } = engine;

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

function failure(code: OpErrorCode, message: string, detail?: unknown): OpFailure {
  return detail === undefined
    ? { ok: false, code, message }
    : { ok: false, code, message, detail };
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Deterministic per LOGICAL operation: the same intent replays, a different one collides. */
function idempotencyFor(command: string, payload: unknown) {
  return makeIdempotencyKey(`${command}:${canonicalHash(payload)}`);
}

// ═══════════════════════════ context ═══════════════════════════

const WorkspaceContext = React.createContext<WorkspaceContextValue | null>(null);

/** Role switching is deliberately NOT part of the frozen contract, so it has its own channel. */
export interface ActorControl {
  actor: Actor;
  actors: readonly Actor[];
  setActorId(id: ActorId): void;
}

const ActorContext = React.createContext<ActorControl | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const value = React.useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return value;
}

/** For a role switcher. Returns null outside the provider so chrome can render without one. */
export function useActorControl(): ActorControl | null {
  return React.useContext(ActorContext);
}

// ═══════════════════════════ the provider ═══════════════════════════

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  // `loading` on the server AND on the first client render: IndexedDB does not exist during
  // SSR, so nothing may touch storage before the mount effect runs.
  const [status, setStatus] = React.useState<WorkspaceStatus>({ phase: 'loading' });
  const [loaded, setLoaded] = React.useState<LoadedWorkspace | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [lastError, setLastError] = React.useState<{ code: string; message: string } | null>(null);
  const [actorId, setActorIdState] = React.useState<ActorId>(DEFAULT_ACTOR_ID);

  const actor = React.useMemo<Actor>(
    () => DEMO_ACTORS.find((a) => a.id === actorId) ?? DEMO_ACTORS[0],
    [actorId]
  );

  const engineRef = React.useRef<Engine | null>(null);
  const messagesRef = React.useRef<MessageIndex>(new Map());
  const aliveRef = React.useRef(true);

  // ── mount: open the store, seed it if empty, read a snapshot ──────────────
  React.useEffect(() => {
    aliveRef.current = true;
    let cancelled = false;

    async function start() {
      if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
        setStatus({
          phase: 'error',
          message:
            'This browser has no IndexedDB, which the local demo workspace stores its data in. ' +
            'Private-browsing modes in some browsers disable it.',
        });
        return;
      }

      try {
        const seed = buildSeed();
        const engine = createEngine(seed, actor);
        engineRef.current = engine;

        const conversations = await engine.store.listConversations();
        const analysisRuns = await engine.store.listAnalysisRuns();
        const needsSeeding =
          conversations.length < seed.conversationScripts.length || analysisRuns.length === 0;

        if (needsSeeding) {
          setStatus({
            phase: 'seeding',
            detail: 'Opening the local workspace database…',
          });
          await bootstrapWorkspace({
            store: engine.store,
            seed,
            setClock: engine.setClock,
            onProgress: (progress: BootstrapProgress) => {
              if (cancelled) return;
              setStatus({ phase: 'seeding', detail: progress.detail });
            },
          });
          engine.releaseClock();
        }

        const next = await loadWorkspace(engine, actor);
        if (cancelled) return;
        messagesRef.current = next.messages;
        setLoaded(next);
        setStatus({ phase: 'ready' });
      } catch (error) {
        if (cancelled) return;
        setStatus({ phase: 'error', message: describeError(error) });
      }
    }

    void start();
    return () => {
      cancelled = true;
      aliveRef.current = false;
      engineRef.current?.releaseClock();
    };
    // The actor is part of the store's context (it stamps every audit row), so switching
    // actor rebuilds the engine. The data is already seeded by then, so this is cheap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor]);

  // ── refresh + the mutation boundary ──────────────────────────────────────

  const refresh = React.useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = await loadWorkspace(engine, actor);
    if (!aliveRef.current) return;
    messagesRef.current = next.messages;
    setLoaded(next);
  }, [actor]);

  /**
   * The single place a mutation can fail. Nothing below throws at a surface: an exception
   * from core (a compiler that refuses, a template that does not exist) is a failed operation,
   * and a failed operation is something the UI must be able to render.
   */
  const withOp = React.useCallback(
    async <T,>(
      capability: Capability | null,
      run: (engine: Engine) => Promise<OpResult<T>>
    ): Promise<OpResult<T>> => {
      const engine = engineRef.current;
      if (!engine) {
        const result = failure('precondition_failed', 'The workspace is still loading.');
        setLastError({ code: result.code, message: result.message });
        return result;
      }
      if (capability && !roleCan(actor.role, capability)) {
        const result = failure(
          'forbidden',
          `${actor.displayName} (${actor.role.replace(/_/g, ' ')}) does not have the '${capability}' capability.`
        );
        setLastError({ code: result.code, message: result.message });
        return result;
      }

      setBusy(true);
      try {
        const result = await run(engine);
        // Re-read either way: a conflict means the world moved, and the UI should see where to.
        await refresh();
        if (result.ok) setLastError(null);
        else setLastError({ code: result.code, message: result.message });
        return result;
      } catch (error) {
        const result = failure('invalid', describeError(error));
        setLastError({ code: result.code, message: result.message });
        return result;
      } finally {
        if (aliveRef.current) setBusy(false);
      }
    },
    [actor, refresh]
  );

  // ── actions ──────────────────────────────────────────────────────────────

  const actions = React.useMemo<WorkspaceActions>(() => {
    const openConversation = async (
      engine: Engine,
      previewCandidate: boolean
    ): Promise<OpResult<Conversation>> => {
      const deployment = await engine.store.getDeployment();
      const candidate =
        deployment.posture.state === 'stable' ? null : deployment.posture.candidateVersionId;
      const assignedVersionId =
        previewCandidate && candidate ? candidate : deployment.primaryVersionId;

      const id = makeConversationId(engine.ids.next('cnv'));
      const startedAt = iso(engine.now());
      return engine.store.startConversation({
        id,
        workspaceId: engine.seed.workspace.id,
        botId: engine.seed.bot.id,
        externalId: String(id),
        source: 'demo_playground',
        // Live because it happened here, now — not part of the labelled scenario corpus.
        dataOrigin: 'live',
        assignedVersionId,
        startedAt,
        endedAt: null,
      });
    };

    return {
      async sendChat(input): Promise<OpResult<ChatResult>> {
        return withOp<ChatResult>('chat.send', async (engine) => {
          let conversationId = input.conversationId;
          if (conversationId === null) {
            const opened = await openConversation(engine, false);
            if (!opened.ok) return opened;
            conversationId = opened.value.id;
          }

          const conversation = await engine.store.getConversation(conversationId);
          if (!conversation) {
            return failure('not_found', `Conversation ${conversationId} no longer exists.`);
          }
          const version = await engine.store.getVersion(conversation.assignedVersionId);
          if (!version) {
            return failure(
              'not_found',
              `The version this conversation is pinned to (${conversation.assignedVersionId}) is missing.`
            );
          }

          const [overlay, priorMessages, stateBefore] = await Promise.all([
            engine.store.getOverlay(),
            engine.store.listMessages(conversationId),
            engine.store.getConversationState(conversationId),
          ]);

          const { frame, stateAfter } = runTurn(
            {
              manifest: version.manifest,
              overlay,
              stateBefore,
              shopperMessage: input.text,
              history: priorMessages.map((m) => ({ role: m.role, text: m.text })),
            },
            { index: engine.indexFor(version) }
          );

          const snapshot: RuntimeSnapshotRef = {
            versionId: version.id,
            manifestHash: version.manifestHash,
            overlayGeneration: overlay.generation,
          };

          const recorded = await engine.store.recordChatTurn({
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
        return withOp('chat.send', (engine) =>
          openConversation(engine, opts?.previewCandidate === true)
        );
      },

      async runAnalysis() {
        return withOp('patch.draft', async (engine) => {
          const gaps = await engine.store.listGapEvents();
          // A NEW run every time. Membership is frozen the moment it is written, so a later
          // re-clustering can never rewrite what an earlier patch cited as its evidence.
          const result = coreRunAnalysis(
            gaps,
            DEFAULT_GAP_ANALYSIS_CONFIG,
            engine.ids,
            () => Date.now(),
            { workspaceId: engine.seed.workspace.id, botId: engine.seed.bot.id }
          );
          return engine.store.saveAnalysis(result.run, result.clusters);
        });
      },

      async dismissCluster(id: ClusterId) {
        return withOp('patch.draft', (engine) => engine.store.setClusterStatus(id, 'dismissed'));
      },

      async draftPatch(clusterId: ClusterId) {
        return withOp<Patch>('patch.draft', async (engine) => {
          const clusters = await engine.store.listClusters();
          const cluster = clusters.find((c) => c.id === clusterId);
          if (!cluster) return failure('not_found', `Cluster ${clusterId} not found.`);

          const deployment = await engine.store.getDeployment();
          const baseVersion = await engine.store.getVersion(deployment.primaryVersionId);
          if (!baseVersion) return failure('not_found', 'The deployed version is missing.');

          const gaps = await engine.store.listGapEvents();
          // Throws when no reviewed template overlaps the cluster — proposing an unrelated
          // template is worse than proposing nothing, so that becomes a rendered refusal.
          const patch = draftPatchFromCluster(
            cluster,
            gaps,
            baseVersion.manifest.templates,
            {
              botId: engine.seed.bot.id,
              baseVersionId: baseVersion.id,
              observedGeneration: deployment.generation,
              actor,
            },
            () => Date.now(),
            engine.ids
          );
          return engine.store.createPatch(patch);
        });
      },

      async provideFact(input) {
        return withOp<Patch>('fact.attest', async (engine) => {
          const patch = await engine.store.getPatch(input.patchId);
          if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);
          const baseVersion = await engine.store.getVersion(patch.baseVersionId);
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

          const provided = coreProvideFact(
            patch,
            input.key,
            input.value,
            input.provenance,
            template
          );
          if (!provided.ok) return provided;

          return engine.store.updatePatch({
            patchId: patch.id,
            expectedRevision: patch.revision,
            mutate: () => provided.value,
          });
        });
      },

      async markFactUnknown(input) {
        return withOp<Patch>('fact.attest', async (engine) => {
          const patch = await engine.store.getPatch(input.patchId);
          if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);

          const opened = openPolicyTask(patch, input.key, actor.id, () => Date.now(), engine.ids);
          if (!opened.ok) return opened;

          // Task first: a patch input pointing at a task that does not exist would be a
          // dangling reference, whereas a task with no patch pointer is merely orphaned work.
          const task = await engine.store.upsertPolicyTask(opened.value.task);
          if (!task.ok) return task;

          return engine.store.updatePatch({
            patchId: patch.id,
            expectedRevision: patch.revision,
            mutate: () => opened.value.patch,
          });
        });
      },

      async compileCandidate(patchId: PatchId) {
        return withOp<BrainVersion>('patch.draft', async (engine) => {
          const patch = await engine.store.getPatch(patchId);
          if (!patch) return failure('not_found', `Patch ${patchId} not found.`);
          const baseVersion = await engine.store.getVersion(patch.baseVersionId);
          if (!baseVersion) return failure('not_found', 'The patch’s base version is missing.');

          const [existingFacts, overlay] = await Promise.all([
            engine.store.listFacts(),
            engine.store.getOverlay(),
          ]);
          const at = iso(new Date().toISOString());

          // Materialize only the values that are not ALREADY the approved answer. Without this
          // guard, compiling twice would mint a second identical revision of every fact and
          // make the ledger read like the merchant changed their mind.
          const needed = patch.factInputs.filter((input) => {
            if (input.status !== 'provided') return false;
            const current = resolveApproved(existingFacts, input.key, at);
            return !current || current.valueHash !== canonicalHash(input.value);
          });

          const newFacts = materializeFacts(
            { ...patch, factInputs: needed },
            engine.ids,
            () => Date.now(),
            actor,
            existingFacts
          );
          for (const fact of newFacts) {
            const inserted = await engine.store.insertFactRevision(fact);
            if (!inserted.ok) return inserted;
          }

          const facts = newFacts.length > 0 ? await engine.store.listFacts() : existingFacts;

          // ★ Compile against revision + 1. `updatePatch` below bumps the revision, and
          // preflight demands the candidate was compiled from the patch's CURRENT revision.
          // Compiling against the revision the write will produce is what keeps the two equal.
          const compiled = coreCompileCandidate({
            basePatch: { ...patch, revision: patch.revision + 1 },
            baseVersion,
            facts,
            products: baseVersion.manifest.products,
            ids: engine.ids,
            clock: () => Date.now(),
            actor,
            overlay,
            at,
          });
          if (!compiled.ok) {
            return failure(
              'precondition_failed',
              compiled.errors.join(' · '),
              compiled.errors
            );
          }

          const inserted = await engine.store.insertVersion(compiled.version);
          if (!inserted.ok) return inserted;

          const updated = await engine.store.updatePatch({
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
        return withOp<EvalRun>('eval.run', async (engine) => {
          const patch = await engine.store.getPatch(patchId);
          if (!patch) return failure('not_found', `Patch ${patchId} not found.`);
          if (!patch.candidateVersionId) {
            return failure(
              'precondition_failed',
              'This patch has no compiled candidate yet — compile it before running the suite.'
            );
          }

          const [baseVersion, candidateVersion, overlay, suites] = await Promise.all([
            engine.store.getVersion(patch.baseVersionId),
            engine.store.getVersion(patch.candidateVersionId),
            engine.store.getOverlay(),
            engine.store.listSuites(),
          ]);
          if (!baseVersion) return failure('not_found', 'The patch’s base version is missing.');
          if (!candidateVersion) return failure('not_found', 'The compiled candidate is missing.');

          const suite = suites[0];
          if (!suite) return failure('not_found', 'No eval suite has been published.');
          const suiteVersion = await engine.store.getSuiteVersion(suite.currentVersionId);
          if (!suiteVersion) return failure('not_found', 'The suite’s current version is missing.');

          const run = coreRunEval({
            id: makeEvalRunId(engine.ids.next('evl')),
            workspaceId: engine.seed.workspace.id,
            botId: engine.seed.bot.id,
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
            createdAt: iso(new Date().toISOString()),
            /**
             * NO SHARED INDEX. `runEval` passes one options object to BOTH variants, so
             * supplying `engine.indexFor(baseVersion)` here made the candidate retrieve
             * against the BASE corpus — an article the patch adds could never be found while
             * evaluating the patch. The run would report "unchanged, no regressions" for
             * behaviour it had not tested, and that clean result is exactly what unlocks
             * approval and promotion.
             *
             * Each variant now builds its own index from its own manifest. Indexing a
             * ~12-article corpus twice is trivially cheap; an eval that silently skips the
             * change it is meant to verify is not.
             */
          });

          // NOTE: the patch is deliberately NOT written here. See the header — a status write
          // would bump the revision and orphan the candidate this run just evaluated.
          return engine.store.insertEvalRun(run);
        });
      },

      async approvePatch(input) {
        return withOp<PatchApproval>('patch.approve', async (engine) => {
          const patch = await engine.store.getPatch(input.patchId);
          if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);
          if (!patch.candidateVersionId) {
            return failure('precondition_failed', 'This patch has no compiled candidate to approve.');
          }
          const [candidate, evalRuns] = await Promise.all([
            engine.store.getVersion(patch.candidateVersionId),
            engine.store.listEvalRuns(),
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
            workspaceId: engine.seed.workspace.id,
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
            createdAt: iso(new Date().toISOString()),
          };
          // As with runEval: no patch write. The approval signs the revision; bumping it here
          // would invalidate the very signature being recorded.
          return engine.store.putApproval(approval);
        });
      },

      async previewCandidate(versionId: VersionId) {
        return withOp('deployment.preview', async (engine) => {
          const deployment = await engine.store.getDeployment();
          return engine.store.previewCandidate({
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
        return withOp('deployment.stage', async (engine) => {
          const deployment = await engine.store.getDeployment();
          return engine.store.stageCandidate({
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
        return withOp('deployment.promote', async (engine) => {
          const patch = await engine.store.getPatch(input.patchId);
          if (!patch) return failure('not_found', `Patch ${input.patchId} not found.`);
          if (!patch.candidateVersionId) {
            return failure('precondition_failed', 'This patch has no compiled candidate to promote.');
          }
          const deployment = await engine.store.getDeployment();

          const promoted = await engine.store.promoteCandidate({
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

          // Bookkeeping AFTER the swap. The DeploymentTransition log is the authoritative
          // record of what shipped; these two writes only keep the patch and cluster rows
          // readable, and the revision bump no longer matters once promotion has happened.
          await engine.store.updatePatch({
            patchId: patch.id,
            expectedRevision: patch.revision,
            mutate: (current) => ({
              ...current,
              status: 'promoted',
              approvedEvalRunId: input.evalRunId,
            }),
          });
          await engine.store.setClusterStatus(patch.clusterId, 'patched');

          return promoted;
        });
      },

      async rollbackTo(versionId: VersionId) {
        return withOp('deployment.rollback', async (engine) => {
          const deployment = await engine.store.getDeployment();
          return engine.store.rollbackTo({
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
        return withOp('fact.attest', async (engine) => {
          const overlay = await engine.store.getOverlay();
          return engine.store.revokeFact({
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
        const engine = engineRef.current;
        if (!engine) return;
        setBusy(true);
        setLastError(null);
        try {
          setStatus({ phase: 'seeding', detail: 'Clearing the local workspace…' });
          await engine.store.reset();
          await bootstrapWorkspace({
            store: engine.store,
            seed: engine.seed,
            setClock: engine.setClock,
            onProgress: (progress) => {
              if (!aliveRef.current) return;
              setStatus({ phase: 'seeding', detail: progress.detail });
            },
          });
          engine.releaseClock();
          await refresh();
          if (aliveRef.current) setStatus({ phase: 'ready' });
        } catch (error) {
          if (aliveRef.current) setStatus({ phase: 'error', message: describeError(error) });
        } finally {
          if (aliveRef.current) setBusy(false);
        }
      },
    };
  }, [actor, refresh, withOp]);

  // ── selectors ────────────────────────────────────────────────────────────

  const select = React.useMemo<WorkspaceSelectors>(() => {
    const data = loaded?.snapshot ?? null;
    const messages = messagesRef.current;

    return {
      conversationMessages(id: ConversationId): Message[] {
        return messages.get(id) ?? [];
      },

      conversationState(id: ConversationId): ConversationState {
        // Folded from the run log rather than stored, so it can never disagree with it.
        return deriveConversationState((data?.botRuns ?? []).filter((r) => r.conversationId === id));
      },

      runsForConversation(id: ConversationId) {
        return (data?.botRuns ?? []).filter((r) => r.conversationId === id);
      },

      gapsForCluster(id: ClusterId) {
        const cluster = data?.clusters.find((c) => c.id === id);
        if (!cluster) return [];
        const members = new Set<string>(cluster.memberGapIds);
        return (data?.gaps ?? []).filter((g) => members.has(g.id));
      },

      latestEvalForPatch(id: PatchId) {
        const runs = (data?.evalRuns ?? []).filter((r) => r.patchId === id);
        return runs.length === 0 ? null : runs[runs.length - 1];
      },

      versionById(id: VersionId) {
        return data?.versions.find((v) => v.id === id) ?? null;
      },

      /**
       * ADVISORY PREVIEW ONLY — never permission. The authoritative check runs inside the
       * store's promotion transaction (`planPromoteCandidate`), which is the only place a
       * concurrent revocation cannot race between the check and the compare-and-swap. Use
       * this to explain and to enable a button; always call `promote` and always prefer the
       * report the store returns on failure over this one.
       */
      preflightForPatch(id: PatchId): PreflightReport | null {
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
        });
      },

      can(capability: Capability): boolean {
        return roleCan(actor.role, capability);
      },
    };
  }, [loaded, actor]);

  const clearError = React.useCallback(() => setLastError(null), []);

  const value = React.useMemo<WorkspaceContextValue>(
    () => ({
      status,
      data: status.phase === 'ready' ? (loaded?.snapshot ?? null) : null,
      actions,
      select,
      busy,
      lastError,
      clearError,
    }),
    [status, loaded, actions, select, busy, lastError, clearError]
  );

  const actorControl = React.useMemo<ActorControl>(
    () => ({ actor, actors: DEMO_ACTORS, setActorId: setActorIdState }),
    [actor]
  );

  return (
    <WorkspaceContext.Provider value={value}>
      <ActorContext.Provider value={actorControl}>{children}</ActorContext.Provider>
    </WorkspaceContext.Provider>
  );
}

// ═══════════════════════════ local helpers ═══════════════════════════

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

export type { FactValue, Provenance, FactKey, Actor, ActorId };
