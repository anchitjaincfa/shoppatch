/**
 * ShopPatch — IndexedDB store for the public browser-local demo.
 *
 * Same rules as MemoryWorkspaceStore, because both delegate every decision to
 * `./semantics`. What is genuinely different here is durability and concurrency:
 *
 *  • ATOMICITY. A command runs in ONE readwrite transaction spanning EVERY object store.
 *    The planner reads its declared stores, the plan is computed synchronously, and the
 *    writes are issued before control returns to the event loop. A partial write is
 *    therefore not expressible: either the transaction commits or it aborts whole.
 *    (Planners are synchronous for exactly this reason — an `await` on anything other than
 *    an IndexedDB request would let the transaction auto-commit mid-command.)
 *
 *  • MULTI-TAB RACES. Two tabs share one database. We take a Web Lock (navigator.locks)
 *    around each command so tabs queue instead of interleaving. Where Web Locks are
 *    unavailable (older browsers, Node under fake-indexeddb) we fall back to an in-process
 *    queue PLUS the generation/revision compare-and-swap that every mutating command
 *    already performs — the CAS is the real guarantee, the lock only avoids wasted work
 *    and needless 'conflict' results.
 *
 * One object store per entity type, out-of-line keys computed by `keyFor`, versioned
 * database name so a schema change cannot silently read stale rows.
 */

import { IdFactory } from '@/core/ids';
import type {
  AnalysisRun,
  AuditEvent,
  Bot,
  BotRun,
  Bps,
  BrainVersion,
  ClusterId,
  ContentHash,
  Conversation,
  ConversationId,
  ConversationState,
  Deployment,
  DeploymentCommand,
  DeploymentTransition,
  EvalRun,
  EvalRunId,
  EvalSuite,
  EvalSuiteVersion,
  FactId,
  FactKey,
  FactRef,
  GapCluster,
  GapEvent,
  IdempotencyKey,
  Iso8601,
  Message,
  OpResult,
  Patch,
  PatchApproval,
  PatchId,
  PolicyFact,
  PolicyTask,
  PreflightReport,
  ProvenanceSource,
  RevocationOverlay,
  StoreContext,
  SuiteId,
  SuiteVersionId,
  UsageEvent,
  VersionId,
  Workspace,
} from '@/core/types';
import {
  ALL_TABLES,
  assertSeedMatchesContext,
  deriveConversationState,
  findFactByRef,
  makePlanContext,
  makeTables,
  order,
  planCreatePatch,
  planInsertEvalRun,
  planInsertFactRevision,
  planInsertSource,
  planInsertVersion,
  planPreviewCandidate,
  planPromoteCandidate,
  planPublishSuiteVersion,
  planPutApproval,
  planRecordChatTurn,
  planRevokeFact,
  planRollbackTo,
  planSaveAnalysis,
  planSetClusterStatus,
  planStageCandidate,
  planStartConversation,
  planUpdatePatch,
  planUpsertPolicyTask,
  plannedWrites,
  READS,
  resolveApprovedFactFrom,
  seedWrites,
  toOpResult,
  type PlanContext,
  type Planned,
  type PromoteResult,
  type RecordChatTurnInput,
  type RecordChatTurnResult,
  type ShopPatchStore,
  type StoreOptions,
  type StoreSeed,
  type TableName,
  type Tables,
} from './semantics';

/** Bump when the object-store layout changes. The name is versioned too, so an old tab
 *  reading a new schema is impossible rather than merely unlikely. */
export const IDB_SCHEMA_VERSION = 1;
export const DEFAULT_DATABASE_PREFIX = 'shoppatch-demo';

/**
 * One database PER (workspace, bot). A single global name would let a second store, opened
 * for a different tenant in the same browser profile, read the first tenant's conversations
 * and facts — the in-memory adapter cannot do that, and the two must not differ on
 * isolation. `assertDatabaseIdentity` then rejects a database whose contents belong to
 * someone else, so an explicitly-passed name cannot reintroduce the hole either.
 */
export function defaultDatabaseName(context: StoreContext): string {
  return `${DEFAULT_DATABASE_PREFIX}-${context.workspaceId}-${context.botId}-v${IDB_SCHEMA_VERSION}`;
}

export interface IndexedDbStoreOptions extends StoreOptions {
  /** Defaults to `defaultDatabaseName(context)`. */
  databaseName?: string;
  /** Injectable for tests (fake-indexeddb) and for non-browser hosts. */
  indexedDB?: IDBFactory;
}

/** Fallback serialisation when navigator.locks is unavailable. Keyed by lock name. */
const localLocks = new Map<string, Promise<unknown>>();

type LockManagerLike = {
  request(name: string, callback: () => Promise<unknown>): Promise<unknown>;
};

async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = (globalThis as { navigator?: { locks?: LockManagerLike } }).navigator?.locks;
  if (locks && typeof locks.request === 'function') {
    return locks.request(name, fn as () => Promise<unknown>) as Promise<T>;
  }
  const previous = localLocks.get(name) ?? Promise.resolve();
  const result = previous.then(() => fn());
  localLocks.set(
    name,
    result.then(
      () => undefined,
      () => undefined
    )
  );
  return result;
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

export class IndexedDbWorkspaceStore implements ShopPatchStore {
  readonly context: StoreContext;

  private readonly seed: StoreSeed;
  private readonly clock: () => number;
  private readonly ids: IdFactory;
  private readonly plan: PlanContext;
  private readonly databaseName: string;
  private readonly factory: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDbStoreOptions) {
    assertSeedMatchesContext(options);
    this.context = options.context;
    this.seed = options.seed;
    this.clock = options.clock ?? (() => Date.now());
    this.ids = options.ids ?? new IdFactory(this.clock);
    this.plan = makePlanContext(this.context, this.ids, this.clock);
    this.databaseName = options.databaseName ?? defaultDatabaseName(options.context);
    const factory = options.indexedDB ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    if (!factory) {
      throw new Error(
        'IndexedDbWorkspaceStore: no IndexedDB implementation available (pass options.indexedDB)'
      );
    }
    this.factory = factory;
  }

  // ── connection & bootstrap ──────────────────────────────────────────────────

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = this.openAndSeed().catch((error) => {
        this.dbPromise = null;
        throw error;
      });
    }
    return this.dbPromise;
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = this.factory.open(this.databaseName, IDB_SCHEMA_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const table of ALL_TABLES) {
          if (!db.objectStoreNames.contains(table)) db.createObjectStore(table);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('failed to open database'));
      request.onblocked = () =>
        reject(new Error(`IndexedDB upgrade blocked for database '${this.databaseName}'`));
    });
  }

  private async openAndSeed(): Promise<IDBDatabase> {
    const db = await this.open();
    await withLock(`${this.databaseName}:bootstrap`, async () => {
      const existing = await this.readAll<Workspace>(db, 'workspaces');
      if (existing.length === 0) {
        await this.applySeed(db);
        return;
      }
      await this.assertDatabaseIdentity(db, existing);
    });
    return db;
  }

  /**
   * "Does ANY workspace exist" is not the question — "is it MINE" is. Reopening a populated
   * database whose tenant differs from this store's context would silently serve another
   * workspace's data under this context's identity.
   */
  private async assertDatabaseIdentity(
    db: IDBDatabase,
    workspaces: readonly Workspace[]
  ): Promise<void> {
    const wrong = workspaces.filter((ws) => ws.id !== this.context.workspaceId);
    if (wrong.length > 0 || workspaces.length !== 1) {
      throw new Error(
        `IndexedDB database '${this.databaseName}' holds workspace(s) ` +
          `[${workspaces.map((ws) => ws.id).join(', ')}], not '${this.context.workspaceId}'`
      );
    }
    const bots = await this.readAll<Bot>(db, 'bots');
    if (!bots.some((bot) => bot.id === this.context.botId)) {
      throw new Error(
        `IndexedDB database '${this.databaseName}' holds bot(s) ` +
          `[${bots.map((b) => b.id).join(', ')}], not '${this.context.botId}'`
      );
    }
  }

  private readAll<T>(db: IDBDatabase, table: TableName): Promise<T[]> {
    const tx = db.transaction([table], 'readonly');
    return promisify(tx.objectStore(table).getAll()) as Promise<T[]>;
  }

  /** Bootstrap writes NO audit event: seeding a fresh demo is not a mutation by an actor. */
  private applySeed(db: IDBDatabase): Promise<void> {
    return new Promise((resolve, reject) => {
      const writes = seedWrites(this.seed, this.context.actor);
      const tx = db.transaction([...new Set(writes.map((x) => x.table))], 'readwrite');
      for (const write of writes) tx.objectStore(write.table).put(write.record, write.key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('seed transaction aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('seed transaction failed'));
    });
  }

  // ── transactional core ──────────────────────────────────────────────────────

  /**
   * Reads the declared stores inside a single transaction and hands them to `project`.
   * Reads are issued together and the projection runs from the last success callback, so
   * the snapshot is consistent.
   */
  private runTx<T>(
    db: IDBDatabase,
    mode: IDBTransactionMode,
    declared: readonly TableName[],
    project: (tables: Tables, tx: IDBTransaction) => { value: T; writes?: { table: TableName; key: string; record: unknown }[]; abort?: boolean }
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      // A write command spans EVERY store: a plan may touch audit/usage/idempotency in
      // addition to its declared reads, and one transaction over all of them is what makes
      // a partial write impossible.
      const scope = mode === 'readwrite' ? [...ALL_TABLES] : [...declared];
      const tx = db.transaction(scope, mode);
      const loaded: Record<string, unknown[]> = {};
      let outcome: T | undefined;
      let intentionalAbort = false;
      let failed: unknown = null;
      let pending = declared.length;

      const finish = () => {
        let projected;
        try {
          projected = project(makeTables(loaded as Partial<Tables>, declared), tx);
        } catch (error) {
          failed = error;
          intentionalAbort = true;
          tx.abort();
          return;
        }
        outcome = projected.value;
        if (projected.abort) {
          intentionalAbort = true;
          tx.abort();
          return;
        }
        // A throwing put (an unclonable value, a bad key) must abort the whole transaction
        // and surface, not leave this promise pending forever.
        try {
          for (const write of projected.writes ?? []) {
            tx.objectStore(write.table).put(write.record, write.key);
          }
        } catch (error) {
          failed = error;
          intentionalAbort = true;
          tx.abort();
        }
      };

      tx.oncomplete = () => resolve(outcome as T);
      tx.onabort = () => {
        if (failed) reject(failed);
        else if (intentionalAbort) resolve(outcome as T);
        else reject(tx.error ?? new Error('transaction aborted'));
      };
      tx.onerror = () => {
        if (!intentionalAbort) reject(tx.error ?? new Error('transaction failed'));
      };

      if (pending === 0) {
        finish();
        return;
      }
      for (const table of declared) {
        const request = tx.objectStore(table).getAll();
        request.onsuccess = () => {
          loaded[table] = request.result as unknown[];
          pending -= 1;
          if (pending === 0) finish();
        };
      }
    });
  }

  private async query<T>(declared: readonly TableName[], fn: (t: Tables) => T): Promise<T> {
    const db = await this.db();
    return this.runTx(db, 'readonly', declared, (tables) => ({ value: fn(tables) }));
  }

  private async command<T>(
    declared: readonly TableName[],
    planner: (t: Tables) => Planned<T>
  ): Promise<OpResult<T>> {
    const db = await this.db();
    return withLock(`${this.databaseName}:command`, () =>
      this.runTx<OpResult<T>>(db, 'readwrite', declared, (tables) => {
        const planned = planner(tables);
        // `plannedWrites` throws if a REJECTED plan tries to touch anything but its
        // idempotency record, so "no domain change on failure" is enforced structurally
        // rather than by aborting and hoping no future edit adds a write.
        const writes = plannedWrites(planned);
        return {
          value: toOpResult(planned),
          // Nothing to persist at all: abort so the failure never opens a commit.
          abort: writes.length === 0 && !planned.ok,
          writes,
        };
      })
    );
  }

  // ── demo affordances ────────────────────────────────────────────────────────

  async reset(): Promise<void> {
    const db = await this.db();
    await withLock(`${this.databaseName}:command`, async () => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([...ALL_TABLES], 'readwrite');
        for (const table of ALL_TABLES) tx.objectStore(table).clear();
        for (const write of seedWrites(this.seed, this.context.actor)) {
          tx.objectStore(write.table).put(write.record, write.key);
        }
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('reset aborted'));
        tx.onerror = () => reject(tx.error ?? new Error('reset failed'));
      });
    });
  }

  async seedManifestHash(): Promise<ContentHash> {
    return this.seed.primaryVersion.manifestHash;
  }

  /** Releases the connection so another tab can perform a version upgrade. */
  async close(): Promise<void> {
    if (!this.dbPromise) return;
    const db = await this.dbPromise;
    db.close();
    this.dbPromise = null;
  }

  // ── tenancy ─────────────────────────────────────────────────────────────────

  getWorkspace(): Promise<Workspace> {
    return this.query(['workspaces'], (t) => t.workspaces[0]);
  }

  getBot(): Promise<Bot> {
    return this.query(['bots'], (t) => t.bots[0]);
  }

  // ── knowledge ───────────────────────────────────────────────────────────────

  listFacts(): Promise<PolicyFact[]> {
    return this.query(['facts'], (t) => order.facts(t.facts));
  }

  resolveApprovedFact(key: FactKey, at: Iso8601): Promise<PolicyFact | null> {
    return this.query(['facts'], (t) => resolveApprovedFactFrom(t.facts, key, at));
  }

  getFactByRef(ref: FactRef): Promise<PolicyFact | null> {
    return this.query(['facts'], (t) => findFactByRef(t.facts, ref));
  }

  insertFactRevision(fact: PolicyFact): Promise<OpResult<PolicyFact>> {
    return this.command(READS.insertFactRevision, (t) =>
      planInsertFactRevision(t, fact, this.plan)
    );
  }

  listSources(): Promise<ProvenanceSource[]> {
    return this.query(['sources'], (t) => order.sources(t.sources));
  }

  insertSource(s: ProvenanceSource): Promise<OpResult<ProvenanceSource>> {
    return this.command(READS.insertSource, (t) => planInsertSource(t, s, this.plan));
  }

  listPolicyTasks(): Promise<PolicyTask[]> {
    return this.query(['policyTasks'], (t) => order.policyTasks(t.policyTasks));
  }

  upsertPolicyTask(task: PolicyTask): Promise<OpResult<PolicyTask>> {
    return this.command(READS.upsertPolicyTask, (t) => planUpsertPolicyTask(t, task, this.plan));
  }

  getOverlay(): Promise<RevocationOverlay> {
    return this.query(['overlays'], (t) => t.overlays[0]);
  }

  revokeFact(input: {
    factId: FactId;
    expectedOverlayGeneration: number;
    idempotencyKey: IdempotencyKey;
  }): Promise<OpResult<RevocationOverlay>> {
    return this.command(READS.revokeFact, (t) => planRevokeFact(t, input, this.plan));
  }

  // ── versions ────────────────────────────────────────────────────────────────

  getVersion(id: VersionId): Promise<BrainVersion | null> {
    return this.query(['versions'], (t) => t.versions.find((v) => v.id === id) ?? null);
  }

  listVersions(): Promise<BrainVersion[]> {
    return this.query(['versions'], (t) => order.versions(t.versions));
  }

  insertVersion(v: BrainVersion): Promise<OpResult<BrainVersion>> {
    return this.command(READS.insertVersion, (t) => planInsertVersion(t, v, this.plan));
  }

  // ── deployment ──────────────────────────────────────────────────────────────

  getDeployment(): Promise<Deployment> {
    return this.query(['deployments'], (t) => t.deployments[0]);
  }

  listTransitions(): Promise<DeploymentTransition[]> {
    return this.query(['transitions'], (t) => order.transitions(t.transitions));
  }

  previewCandidate(cmd: DeploymentCommand): Promise<OpResult<Deployment>> {
    return this.command(READS.previewCandidate, (t) => planPreviewCandidate(t, cmd, this.plan));
  }

  stageCandidate(cmd: DeploymentCommand & { canaryBps: Bps }): Promise<OpResult<Deployment>> {
    return this.command(READS.stageCandidate, (t) => planStageCandidate(t, cmd, this.plan));
  }

  promoteCandidate(
    cmd: DeploymentCommand & { patchId: PatchId; evalRunId: EvalRunId }
  ): Promise<OpResult<{ deployment: Deployment; preflight: PreflightReport }>> {
    return this.command<PromoteResult>(READS.promoteCandidate, (t) =>
      planPromoteCandidate(t, cmd, this.plan)
    );
  }

  rollbackTo(
    cmd: Omit<DeploymentCommand, 'candidateVersionId'> & { targetVersionId: VersionId }
  ): Promise<OpResult<Deployment>> {
    return this.command(READS.rollbackTo, (t) => planRollbackTo(t, cmd, this.plan));
  }

  // ── conversations ───────────────────────────────────────────────────────────

  listConversations(): Promise<Conversation[]> {
    return this.query(['conversations'], (t) => order.conversations(t.conversations));
  }

  getConversation(id: ConversationId): Promise<Conversation | null> {
    return this.query(['conversations'], (t) => t.conversations.find((c) => c.id === id) ?? null);
  }

  startConversation(c: Conversation): Promise<OpResult<Conversation>> {
    return this.command(READS.startConversation, (t) => planStartConversation(t, c, this.plan));
  }

  listMessages(conversationId: ConversationId): Promise<Message[]> {
    return this.query(['messages'], (t) =>
      order.messages(t.messages.filter((m) => m.conversationId === conversationId))
    );
  }

  recordChatTurn(input: RecordChatTurnInput): Promise<OpResult<RecordChatTurnResult>> {
    return this.command(READS.recordChatTurn, (t) => planRecordChatTurn(t, input, this.plan));
  }

  listBotRuns(): Promise<BotRun[]> {
    return this.query(['botRuns'], (t) => order.botRuns(t.botRuns));
  }

  getConversationState(id: ConversationId): Promise<ConversationState> {
    return this.query(['botRuns'], (t) =>
      deriveConversationState(t.botRuns.filter((r) => r.conversationId === id))
    );
  }

  // ── gaps ────────────────────────────────────────────────────────────────────

  listGapEvents(): Promise<GapEvent[]> {
    return this.query(['gapEvents'], (t) => order.gapEvents(t.gapEvents));
  }

  listClusters(): Promise<GapCluster[]> {
    return this.query(['clusters'], (t) => order.clusters(t.clusters));
  }

  listAnalysisRuns(): Promise<AnalysisRun[]> {
    return this.query(['analysisRuns'], (t) => order.analysisRuns(t.analysisRuns));
  }

  saveAnalysis(run: AnalysisRun, clusters: GapCluster[]): Promise<OpResult<AnalysisRun>> {
    return this.command(READS.saveAnalysis, (t) => planSaveAnalysis(t, run, clusters, this.plan));
  }

  setClusterStatus(id: ClusterId, status: GapCluster['status']): Promise<OpResult<GapCluster>> {
    return this.command(READS.setClusterStatus, (t) =>
      planSetClusterStatus(t, id, status, this.plan)
    );
  }

  // ── patches ─────────────────────────────────────────────────────────────────

  listPatches(): Promise<Patch[]> {
    return this.query(['patches'], (t) => order.patches(t.patches));
  }

  getPatch(id: PatchId): Promise<Patch | null> {
    return this.query(['patches'], (t) => t.patches.find((p) => p.id === id) ?? null);
  }

  createPatch(p: Patch): Promise<OpResult<Patch>> {
    return this.command(READS.createPatch, (t) => planCreatePatch(t, p, this.plan));
  }

  updatePatch(input: {
    patchId: PatchId;
    expectedRevision: number;
    mutate: (current: Patch) => Patch;
  }): Promise<OpResult<Patch>> {
    return this.command(READS.updatePatch, (t) => planUpdatePatch(t, input, this.plan));
  }

  putApproval(a: PatchApproval): Promise<OpResult<PatchApproval>> {
    return this.command(READS.putApproval, (t) => planPutApproval(t, a, this.plan));
  }

  listApprovals(patchId: PatchId): Promise<PatchApproval[]> {
    return this.query(['approvals'], (t) =>
      order.approvals(t.approvals.filter((a) => a.patchId === patchId))
    );
  }

  // ── evaluation ──────────────────────────────────────────────────────────────

  listSuites(): Promise<EvalSuite[]> {
    return this.query(['suites'], (t) => order.suites(t.suites));
  }

  getSuiteVersion(id: SuiteVersionId): Promise<EvalSuiteVersion | null> {
    return this.query(['suiteVersions'], (t) => t.suiteVersions.find((v) => v.id === id) ?? null);
  }

  listSuiteVersions(suiteId: SuiteId): Promise<EvalSuiteVersion[]> {
    return this.query(['suiteVersions'], (t) =>
      order.suiteVersions(t.suiteVersions.filter((v) => v.suiteId === suiteId))
    );
  }

  publishSuiteVersion(v: EvalSuiteVersion): Promise<OpResult<EvalSuiteVersion>> {
    return this.command(READS.publishSuiteVersion, (t) => planPublishSuiteVersion(t, v, this.plan));
  }

  listEvalRuns(): Promise<EvalRun[]> {
    return this.query(['evalRuns'], (t) => order.evalRuns(t.evalRuns));
  }

  insertEvalRun(r: EvalRun): Promise<OpResult<EvalRun>> {
    return this.command(READS.insertEvalRun, (t) => planInsertEvalRun(t, r, this.plan));
  }

  // ── observability ───────────────────────────────────────────────────────────

  listAudit(): Promise<AuditEvent[]> {
    return this.query(['audit'], (t) => order.audit(t.audit));
  }

  listUsage(): Promise<UsageEvent[]> {
    return this.query(['usage'], (t) => order.usage(t.usage));
  }
}
