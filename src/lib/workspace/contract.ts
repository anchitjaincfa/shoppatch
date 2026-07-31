/**
 * Serial-owned. The React-facing contract.
 *
 * This is the second freeze point: the app layer implements it, and every feature surface
 * codes against it, so both can be built at the same time without meeting in the middle.
 *
 * Design rules this encodes:
 *  - Feature components NEVER import a store adapter or call core commands directly. They
 *    consume this hook. That keeps the demo (IndexedDB) and authenticated (Postgres)
 *    backends interchangeable at exactly one seam.
 *  - Every mutation returns OpResult. A conflict is a conflict — surfaces must render it,
 *    never swallow it or retry silently behind the user's back.
 *  - Nothing here computes a domain fact. Derivation belongs in core/; this only moves data.
 */

'use client';

import type {
  Actor,
  AnalysisRun,
  AssertionResult,
  AuditEvent,
  Bot,
  Bps,
  BrainVersion,
  Capability,
  Conversation,
  ConversationState,
  DecisionFrame,
  Deployment,
  DeploymentTransition,
  EvalRun,
  EvalSuite,
  EvalSuiteVersion,
  FactKey,
  FactValue,
  GapCluster,
  GapEvent,
  Message,
  OpResult,
  Patch,
  PatchApproval,
  PolicyFact,
  PolicyTask,
  PreflightReport,
  ProductSnapshot,
  Provenance,
  ProvenanceSource,
  RevocationOverlay,
  BotRun,
  Workspace,
  ClusterId,
  ConversationId,
  EvalRunId,
  PatchId,
  VersionId,
} from '@/core/types';

/** Everything a surface can read. One snapshot, refreshed after every mutation. */
export interface WorkspaceSnapshot {
  workspace: Workspace;
  bot: Bot;
  actor: Actor;

  facts: PolicyFact[];
  sources: ProvenanceSource[];
  policyTasks: PolicyTask[];
  products: ProductSnapshot[];
  overlay: RevocationOverlay;

  versions: BrainVersion[];
  deployment: Deployment;
  transitions: DeploymentTransition[];

  conversations: Conversation[];
  botRuns: BotRun[];

  gaps: GapEvent[];
  analysisRuns: AnalysisRun[];
  clusters: GapCluster[];

  patches: Patch[];
  approvals: Record<string, PatchApproval[]>;

  suites: EvalSuite[];
  suiteVersions: EvalSuiteVersion[];
  evalRuns: EvalRun[];

  audit: AuditEvent[];
  usage: { eventType: string; quantity: number; occurredAt: string }[];
}

/**
 * Honesty tier for a rendered surface. Every screen must declare one — this is the badge
 * the whole credibility argument rests on, so it is a required field, not an option.
 */
export type Provenanced = 'executed' | 'scenario' | 'planned';

export interface ChatResult {
  frame: DecisionFrame;
  messages: Message[];
  gapCreated: boolean;
}

export interface WorkspaceActions {
  /** Runs the real runtime and persists atomically. Returns the executed decision. */
  sendChat(input: {
    conversationId: ConversationId | null;
    text: string;
  }): Promise<OpResult<ChatResult>>;

  /** Opens a new conversation pinned to the currently deployed version. */
  startConversation(opts?: { previewCandidate?: boolean }): Promise<OpResult<Conversation>>;

  /** Re-clusters gaps into a NEW AnalysisRun. Never mutates a previous run. */
  runAnalysis(): Promise<OpResult<AnalysisRun>>;
  dismissCluster(id: ClusterId): Promise<OpResult<GapCluster>>;

  /** Drafts a patch from a cluster. The draft carries evidence and required fact KEYS only. */
  draftPatch(clusterId: ClusterId): Promise<OpResult<Patch>>;
  /** The merchant authorizes an answer. Provenance of kind 'unknown' is rejected here. */
  provideFact(input: {
    patchId: PatchId;
    key: FactKey;
    value: FactValue;
    provenance: Provenance;
  }): Promise<OpResult<Patch>>;
  /**
   * The first-class UNKNOWN path: opens a policy task, bot keeps abstaining.
   *
   * Valid from EITHER state. If the input is still unknown this opens the task; if the
   * merchant already provided a value, this WITHDRAWS it and opens the task in the same
   * call — which is what the UI's "Withdraw — I don't know yet" control means, and what it
   * could not previously do. Withdrawing also drops any candidate compiled from the
   * retracted answer, because that candidate no longer describes an authorized behaviour.
   * Re-invoking it for a key whose task is already open reuses that task rather than
   * raising a duplicate. Returns the updated patch.
   */
  markFactUnknown(input: { patchId: PatchId; key: FactKey }): Promise<OpResult<Patch>>;
  /** Materializes authorized facts and compiles an immutable candidate version. */
  compileCandidate(patchId: PatchId): Promise<OpResult<BrainVersion>>;
  /** Base vs candidate over the frozen suite. Regressions block promotion downstream. */
  runEval(patchId: PatchId): Promise<OpResult<EvalRun>>;
  approvePatch(input: {
    patchId: PatchId;
    evalRunId: EvalRunId;
    comment: string;
  }): Promise<OpResult<PatchApproval>>;

  previewCandidate(versionId: VersionId): Promise<OpResult<Deployment>>;
  stageCandidate(input: { versionId: VersionId; canaryBps: Bps }): Promise<OpResult<Deployment>>;
  promote(input: {
    patchId: PatchId;
    evalRunId: EvalRunId;
  }): Promise<OpResult<{ deployment: Deployment; preflight: PreflightReport }>>;
  rollbackTo(versionId: VersionId): Promise<OpResult<Deployment>>;

  revokeFact(factId: string): Promise<OpResult<RevocationOverlay>>;

  /** Restores the scenario seed. Demo affordance only. */
  resetDemo(): Promise<void>;
}

export interface WorkspaceSelectors {
  conversationMessages(id: ConversationId): Message[];
  conversationState(id: ConversationId): ConversationState;
  runsForConversation(id: ConversationId): BotRun[];
  gapsForCluster(id: ClusterId): GapEvent[];
  latestEvalForPatch(id: PatchId): EvalRun | null;
  versionById(id: VersionId): BrainVersion | null;
  /** Advisory preview of the store's authoritative check. Never treat as permission. */
  preflightForPatch(id: PatchId): PreflightReport | null;
  can(capability: Capability): boolean;
}

export type WorkspaceStatus =
  | { phase: 'loading' }
  | { phase: 'seeding'; detail: string }
  | { phase: 'ready' }
  | { phase: 'error'; message: string };

export interface WorkspaceContextValue {
  status: WorkspaceStatus;
  /** Null until status.phase === 'ready'. Surfaces must handle the loading state. */
  data: WorkspaceSnapshot | null;
  actions: WorkspaceActions;
  select: WorkspaceSelectors;
  /** True while any mutation is in flight, for disabling controls. */
  busy: boolean;
  /** The most recent failed OpResult, for surfacing conflicts. Cleared on next success. */
  lastError: { code: string; message: string } | null;
  clearError(): void;
}

/** Shape returned by the eval comparison view-model, for the Tests surface. */
export interface ScenarioComparison {
  scenarioId: string;
  name: string;
  baseP: boolean;
  candidateP: boolean | null;
  status: 'fixed' | 'regressed' | 'unchanged_pass' | 'unchanged_fail';
  baseText: string;
  candidateText: string | null;
  changedAssertions: { assertion: unknown; base: AssertionResult; candidate: AssertionResult | null }[];
}
