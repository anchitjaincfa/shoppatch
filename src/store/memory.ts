/**
 * ShopPatch — in-memory reference store.
 *
 * This is the canonical implementation: every rule lives in `./semantics`, and this
 * adapter supplies only the three things a backend owes the port —
 *
 *   1. a consistent read snapshot for a command,
 *   2. all-or-nothing application of the resulting writes,
 *   3. serialisation, so two commands cannot interleave between read and write.
 *
 * (3) is what makes the compare-and-swap tests meaningful. Without it, two concurrent
 * promotions would both read generation N and both "succeed", which is precisely the bug
 * the deployment generation exists to prevent.
 *
 * Values are structuredClone'd on the way in and on the way out so callers cannot mutate
 * stored rows by holding a reference — IndexedDB clones for free, and the two adapters
 * must not differ on aliasing either.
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
  EvalSuite,
  EvalSuiteVersion,
  EvalRunId,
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

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryWorkspaceStore implements ShopPatchStore {
  readonly context: StoreContext;

  private readonly seed: StoreSeed;
  private readonly clock: () => number;
  private readonly ids: IdFactory;
  private readonly plan: PlanContext;
  private tables: Map<TableName, Map<string, unknown>> = new Map();
  /** Command serialisation. Every read and write goes through this chain. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: StoreOptions) {
    assertSeedMatchesContext(options);
    this.context = options.context;
    this.seed = options.seed;
    this.clock = options.clock ?? (() => Date.now());
    this.ids = options.ids ?? new IdFactory(this.clock);
    this.plan = makePlanContext(this.context, this.ids, this.clock);
    this.bootstrap();
  }

  // ── infrastructure ──────────────────────────────────────────────────────────

  private bootstrap(): void {
    this.tables = new Map(ALL_TABLES.map((t) => [t, new Map<string, unknown>()]));
    for (const write of seedWrites(this.seed, this.context.actor)) {
      this.tables.get(write.table)!.set(write.key, clone(write.record));
    }
  }

  private table(name: TableName): Map<string, unknown> {
    return this.tables.get(name)!;
  }

  private serialize<T>(fn: () => T): Promise<T> {
    const result = this.queue.then(() => fn());
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private snapshot(declared: readonly TableName[]): Tables {
    const loaded: Record<string, unknown[]> = {};
    for (const t of declared) loaded[t] = clone([...this.table(t).values()]);
    return makeTables(loaded as Partial<Tables>, declared);
  }

  private query<T>(declared: readonly TableName[], fn: (t: Tables) => T): Promise<T> {
    return this.serialize(() => clone(fn(this.snapshot(declared))));
  }

  private command<T>(
    declared: readonly TableName[],
    planner: (t: Tables) => Planned<T>
  ): Promise<OpResult<T>> {
    return this.serialize(() => {
      const planned = planner(this.snapshot(declared));
      // `plannedWrites` yields the full write set on success and ONLY the idempotency
      // record on failure — it throws if a rejected plan tries to touch a domain table.
      // Applying cannot fail, so "all writes or none" is structural here.
      for (const write of plannedWrites(planned)) {
        this.table(write.table).set(write.key, clone(write.record));
      }
      return clone(toOpResult(planned));
    });
  }

  // ── demo affordances ────────────────────────────────────────────────────────

  async reset(): Promise<void> {
    await this.serialize(() => this.bootstrap());
  }

  async seedManifestHash(): Promise<ContentHash> {
    return this.seed.primaryVersion.manifestHash;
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
      planInsertFactRevision(t, clone(fact), this.plan)
    );
  }

  listSources(): Promise<ProvenanceSource[]> {
    return this.query(['sources'], (t) => order.sources(t.sources));
  }

  insertSource(s: ProvenanceSource): Promise<OpResult<ProvenanceSource>> {
    return this.command(READS.insertSource, (t) => planInsertSource(t, clone(s), this.plan));
  }

  listPolicyTasks(): Promise<PolicyTask[]> {
    return this.query(['policyTasks'], (t) => order.policyTasks(t.policyTasks));
  }

  upsertPolicyTask(task: PolicyTask): Promise<OpResult<PolicyTask>> {
    return this.command(READS.upsertPolicyTask, (t) =>
      planUpsertPolicyTask(t, clone(task), this.plan)
    );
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
    return this.command(READS.insertVersion, (t) => planInsertVersion(t, clone(v), this.plan));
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
    return this.command(READS.startConversation, (t) =>
      planStartConversation(t, clone(c), this.plan)
    );
  }

  listMessages(conversationId: ConversationId): Promise<Message[]> {
    return this.query(['messages'], (t) =>
      order.messages(t.messages.filter((m) => m.conversationId === conversationId))
    );
  }

  recordChatTurn(input: RecordChatTurnInput): Promise<OpResult<RecordChatTurnResult>> {
    return this.command(READS.recordChatTurn, (t) => planRecordChatTurn(t, clone(input), this.plan));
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
    return this.command(READS.saveAnalysis, (t) =>
      planSaveAnalysis(t, clone(run), clone(clusters), this.plan)
    );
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
    return this.command(READS.createPatch, (t) => planCreatePatch(t, clone(p), this.plan));
  }

  updatePatch(input: {
    patchId: PatchId;
    expectedRevision: number;
    mutate: (current: Patch) => Patch;
  }): Promise<OpResult<Patch>> {
    return this.command(READS.updatePatch, (t) => planUpdatePatch(t, input, this.plan));
  }

  putApproval(a: PatchApproval): Promise<OpResult<PatchApproval>> {
    return this.command(READS.putApproval, (t) => planPutApproval(t, clone(a), this.plan));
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
    return this.command(READS.publishSuiteVersion, (t) =>
      planPublishSuiteVersion(t, clone(v), this.plan)
    );
  }

  listEvalRuns(): Promise<EvalRun[]> {
    return this.query(['evalRuns'], (t) => order.evalRuns(t.evalRuns));
  }

  insertEvalRun(r: EvalRun): Promise<OpResult<EvalRun>> {
    return this.command(READS.insertEvalRun, (t) => planInsertEvalRun(t, clone(r), this.plan));
  }

  // ── observability ───────────────────────────────────────────────────────────

  listAudit(): Promise<AuditEvent[]> {
    return this.query(['audit'], (t) => order.audit(t.audit));
  }

  listUsage(): Promise<UsageEvent[]> {
    return this.query(['usage'], (t) => order.usage(t.usage));
  }
}
