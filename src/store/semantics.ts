/**
 * ShopPatch — shared store semantics.
 *
 * ── Why this file exists ──────────────────────────────────────────────────────
 * There are two adapters behind `WorkspaceStore` (IndexedDB today, Postgres later).
 * If each one implemented preflight, idempotency, ordering and compare-and-swap in its
 * own way, the conformance suite would be testing two different products. So ALL
 * decision logic lives here as PURE, SYNCHRONOUS functions over plain table arrays:
 *
 *     read tables  →  plan(tables, input, ctx)  →  apply writes atomically
 *
 * An adapter's only job is (a) getting a consistent read snapshot, (b) applying the
 * returned writes all-or-nothing, and (c) serialising commands. It contains no rules.
 *
 * Planners are synchronous on purpose: an IndexedDB transaction auto-commits the moment
 * control returns to the event loop, so nothing between "read" and "write" may await.
 */

import { ENGINE } from '@/core/engine-version';
import { runEval, validateSuite } from '@/core/evals';
import { canonicalHash } from '@/core/hash';
// One definition, in core, so the authoritative check and the advisory mirror agree.
import { productContentHash, projectFactSnapshot } from '@/core/snapshots';
export { productContentHash, projectFactSnapshot };
import type { IdFactory } from '@/core/ids';
import { botRunId, gapId, iso, messageId, transitionId } from '@/core/ids';
import { RuntimeManifestError, runTurn, valueHashScopes } from '@/core/runtime';
import {
  GAP_REASON_CODES,
  type Actor,
  type AnalysisRun,
  type AuditEvent,
  type Bot,
  type BotRun,
  type Bps,
  type BrainVersion,
  type Capability,
  type ClusterId,
  type ContentHash,
  type Conversation,
  type ConversationId,
  type ConversationState,
  type DecisionFrame,
  type DemoWorkspaceStore,
  type Deployment,
  type DeploymentTransition,
  type EvalResult,
  type EvalRun,
  type EvalSuite,
  type EvalSuiteVersion,
  type FactId,
  type FactKey,
  type FactRef,
  type FactSnapshot,
  type GapCluster,
  type GapEvent,
  type GapReasonCode,
  type IdempotencyKey,
  type Iso8601,
  type Message,
  type OpErrorCode,
  type OpResult,
  type Patch,
  type PatchApproval,
  type PatchId,
  type PolicyFact,
  type PolicyTask,
  type PreflightCheck,
  type PreflightReport,
  type ProductSnapshot,
  type ProvenanceSource,
  type ReasonCode,
  type RevocationOverlay,
  type Role,
  type RuntimeSnapshotRef,
  type ScenarioId,
  type SlotName,
  type StoreContext,
  type SuiteVersionId,
  type UsageEvent,
  type VersionId,
  type Workspace,
} from '@/core/types';

// ═══════════════════════════ tables ═══════════════════════════

/** One object store per entity type. Singletons are stores holding exactly one row. */
export const ALL_TABLES = [
  'workspaces',
  'bots',
  'facts',
  'sources',
  'policyTasks',
  'overlays',
  'versions',
  'deployments',
  'transitions',
  'conversations',
  'messages',
  'botRuns',
  'gapEvents',
  'analysisRuns',
  'clusters',
  'patches',
  'approvals',
  'suites',
  'suiteVersions',
  'evalRuns',
  'audit',
  'usage',
  'idempotency',
] as const;

export type TableName = (typeof ALL_TABLES)[number];

/** The frozen outcome of a completed command — success OR failure. */
export type StoredOutcome =
  | { ok: true; value: unknown }
  | { ok: false; code: OpErrorCode; message: string; detail?: unknown };

/**
 * Replaying a command must return the ORIGINAL outcome, so the whole outcome is stored —
 * including failures. Recording only successes would mean a command could fail, the world
 * could change underneath it, and a later replay of the SAME key could then succeed; and a
 * different payload reusing a failed key would not conflict. An idempotency key is spent
 * once, whatever it produced.
 *
 * Keyed by IdempotencyKey; `command` + `requestHash` identify the payload.
 */
export interface IdempotencyRecord {
  key: IdempotencyKey;
  command: string;
  requestHash: ContentHash;
  outcome: StoredOutcome;
  createdAt: Iso8601;
}

export interface Tables {
  workspaces: Workspace[];
  bots: Bot[];
  facts: PolicyFact[];
  sources: ProvenanceSource[];
  policyTasks: PolicyTask[];
  overlays: RevocationOverlay[];
  versions: BrainVersion[];
  deployments: Deployment[];
  transitions: DeploymentTransition[];
  conversations: Conversation[];
  messages: Message[];
  botRuns: BotRun[];
  gapEvents: GapEvent[];
  analysisRuns: AnalysisRun[];
  clusters: GapCluster[];
  patches: Patch[];
  approvals: PatchApproval[];
  suites: EvalSuite[];
  suiteVersions: EvalSuiteVersion[];
  evalRuns: EvalRun[];
  audit: AuditEvent[];
  usage: UsageEvent[];
  idempotency: IdempotencyRecord[];
}

export const OVERLAY_KEY = 'overlay';
export const DEPLOYMENT_KEY = 'production';

/** Out-of-line key for a row. (key, revision) is the fact identity that must be immutable. */
export function keyFor(table: TableName, record: unknown): string {
  const r = record as Record<string, unknown>;
  switch (table) {
    case 'facts':
      return factRowKey(r.key as FactKey, r.revision as number);
    case 'overlays':
      return OVERLAY_KEY;
    case 'deployments':
      return DEPLOYMENT_KEY;
    case 'idempotency':
      return String(r.key);
    default:
      return String(r.id);
  }
}

/**
 * A fact's STORAGE identity is (key, revision), not its FactId — that is what turns
 * "re-writing an existing revision" into a key collision the store rejects, rather than a
 * duplicate row it must notice afterwards. NUL cannot appear in a dotted FactKey, so it
 * separates the two parts unambiguously.
 */
export function factRowKey(key: FactKey, revision: number): string {
  return `${key}\u0000${revision}`;
}

/**
 * Builds the table view a planner sees. Tables the command did not declare THROW on
 * access rather than silently reading as empty — a wrong declaration is then a loud
 * failure in both adapters instead of a semantic difference between them.
 */
export function makeTables(loaded: Partial<Tables>, declared: readonly TableName[]): Tables {
  const out = {} as Tables;
  const allowed = new Set<TableName>(declared);
  for (const t of ALL_TABLES) {
    if (allowed.has(t)) {
      Object.defineProperty(out, t, { value: loaded[t] ?? [], enumerable: true });
    } else {
      Object.defineProperty(out, t, {
        enumerable: false,
        get() {
          throw new Error(`store: table '${t}' was read but not declared by this command`);
        },
      });
    }
  }
  return out;
}

// ═══════════════════════════ plan protocol ═══════════════════════════

export interface Write {
  table: TableName;
  key: string;
  record: unknown;
}

/**
 * A failed plan may carry writes too, but ONLY its idempotency record — see
 * `plannedWrites`, which enforces that structurally so "a rejected command makes no domain
 * change" cannot be weakened by a future edit.
 */
export type Planned<T> =
  | { ok: true; value: T; writes: Write[]; replayed?: boolean }
  | { ok: false; code: OpErrorCode; message: string; detail?: unknown; writes?: Write[] };

export interface PlanContext {
  context: StoreContext;
  nextId(prefix: string): string;
  now(): Iso8601;
}

export function makePlanContext(
  context: StoreContext,
  ids: IdFactory,
  clock: () => number
): PlanContext {
  return {
    context,
    nextId: (prefix) => ids.next(prefix),
    now: () => iso(new Date(clock()).toISOString()),
  };
}

/** Drops the write plan, keeping only what the port promises the caller. */
export function toOpResult<T>(planned: Planned<T>): OpResult<T> {
  if (!planned.ok) {
    const { code, message } = planned;
    return planned.detail !== undefined
      ? { ok: false, code, message, detail: planned.detail }
      : { ok: false, code, message };
  }
  return planned.replayed
    ? { ok: true, value: planned.value, replayed: true }
    : { ok: true, value: planned.value };
}

/**
 * The writes an adapter must apply. For a REJECTED command this is the single guard that
 * keeps "no domain change on failure" true: anything other than an idempotency record is a
 * programming error, and it throws rather than quietly persisting.
 */
export function plannedWrites(planned: Planned<unknown>): Write[] {
  if (planned.ok) return planned.writes;
  const writes = planned.writes ?? [];
  for (const write of writes) {
    if (write.table !== 'idempotency') {
      throw new Error(
        `store: a failed command may only write idempotency records, got '${write.table}'`
      );
    }
  }
  return writes;
}

function w(table: TableName, record: unknown): Write {
  return { table, key: keyFor(table, record), record };
}

function fail<T>(code: OpErrorCode, message: string, detail?: unknown): Planned<T> {
  return detail === undefined
    ? { ok: false, code, message }
    : { ok: false, code, message, detail };
}

// ═══════════════════════════ capabilities (RBAC) ═══════════════════════════
//
// THE STORE IS THE AUTHORITY ON WHAT AN ACTOR MAY DO, not the React layer.
//
// A capability check that lives only in a component is a suggestion: anything holding a
// store handle — another surface, a script, a future server route, a bug — reaches every
// mutating command with nobody's role consulted. So the table lives HERE, once, and the UI
// imports it to decide what to render. `src/lib/workspace/provider.tsx` re-exports these for
// its `can()` helper; there must not be a second copy of the mapping anywhere.
//
// Enforcement is the FIRST thing every mutating planner does — before the idempotency
// lookup, so a forbidden call cannot spend (and thereby poison) a key — and a rejection
// carries no writes at all, so a refused command leaves no domain row and no audit trail.

export const ALL_CAPABILITIES: readonly Capability[] = [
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

/**
 * The capability each MUTATING command requires. Read commands are ungated: every role that
 * can open a workspace holds 'workspace.read', and a store handle exists only because the
 * caller already got past workspace selection.
 */
export const COMMAND_CAPABILITIES = {
  startConversation: 'chat.send',
  recordChatTurn: 'chat.send',
  createPatch: 'patch.draft',
  updatePatch: 'patch.draft',
  saveAnalysis: 'patch.draft',
  setClusterStatus: 'patch.draft',
  // Compiling a candidate is the mechanical tail of drafting a patch, not a deployment act:
  // an inserted version changes nothing a shopper can see until a deployment command moves
  // the pointer at it.
  insertVersion: 'patch.draft',
  insertFactRevision: 'fact.attest',
  insertSource: 'fact.attest',
  upsertPolicyTask: 'fact.attest',
  revokeFact: 'fact.attest',
  putApproval: 'patch.approve',
  insertEvalRun: 'eval.run',
  publishSuiteVersion: 'eval.run',
  previewCandidate: 'deployment.preview',
  stageCandidate: 'deployment.stage',
  promoteCandidate: 'deployment.promote',
  rollbackTo: 'deployment.rollback',
} satisfies Record<string, Capability>;

export type GatedCommand = keyof typeof COMMAND_CAPABILITIES;

/**
 * Returns a rejection when the acting role lacks the command's capability, or null when it
 * is allowed. Deliberately shaped as "a Planned or nothing" so a planner's first line reads
 * `const denied = forbidden(...); if (denied) return denied;` — there is no way to forget the
 * `return`, and no way for a denial to carry writes.
 */
export function forbidden<T>(ctx: PlanContext, command: GatedCommand): Planned<T> | null {
  const capability: Capability = COMMAND_CAPABILITIES[command];
  const actor = ctx.context.actor;
  if (roleCan(actor.role, capability)) return null;
  return fail<T>(
    'forbidden',
    `actor ${actor.id} (${actor.displayName}) has role '${actor.role}', which does not hold the '${capability}' capability required by ${command}`
  );
}

/** Tables each command READS. Writes may target any table. */
export const READS = {
  insertFactRevision: ['facts'],
  insertSource: ['sources'],
  upsertPolicyTask: ['policyTasks'],
  revokeFact: ['facts', 'overlays', 'idempotency'],
  insertVersion: ['versions'],
  previewCandidate: ['versions', 'deployments', 'idempotency'],
  stageCandidate: ['versions', 'deployments', 'idempotency'],
  promoteCandidate: [
    'versions',
    'deployments',
    'patches',
    // The promoted patch's cluster is closed in the SAME write set as the swap.
    'clusters',
    'approvals',
    'evalRuns',
    // The suite, so preflight can require the run to have used its CURRENT version.
    'suites',
    'facts',
    'overlays',
    'idempotency',
  ],
  rollbackTo: ['versions', 'deployments', 'idempotency'],
  startConversation: ['conversations'],
  // versions + overlays: the turn is DECIDED here, against the conversation's pinned
  // manifest and the live overlay, inside the same transaction that writes it.
  recordChatTurn: [
    'conversations',
    'messages',
    'botRuns',
    'versions',
    'overlays',
    'idempotency',
  ],
  saveAnalysis: ['analysisRuns', 'clusters'],
  setClusterStatus: ['clusters'],
  createPatch: ['patches'],
  updatePatch: ['patches'],
  putApproval: ['approvals', 'patches'],
  publishSuiteVersion: ['suites', 'suiteVersions'],
  // versions + overlays: the run is RE-EXECUTED here, against the same immutable manifests
  // and the same pinned overlay the caller claims to have used.
  insertEvalRun: ['evalRuns', 'suiteVersions', 'versions', 'overlays'],
} satisfies Record<string, TableName[]>;

// ═══════════════════════════ ordering ═══════════════════════════
//
// "Ordering is specified, not incidental." Every list* is ascending by (createdAt, id);
// messages ascending by (sequence, id). Entities whose timestamp field is named
// differently (addedAt / startedAt / occurredAt) use that field as their createdAt.
// GapCluster and EvalSuite carry no timestamp at all, so they order by id alone.

function cmp(a: string | number, b: string | number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function orderBy<T>(items: readonly T[], time: (t: T) => string, id: (t: T) => string): T[] {
  return [...items].sort((a, b) => cmp(time(a), time(b)) || cmp(id(a), id(b)));
}

export const order = {
  facts: (xs: readonly PolicyFact[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  sources: (xs: readonly ProvenanceSource[]) => orderBy(xs, (x) => x.addedAt, (x) => x.id),
  policyTasks: (xs: readonly PolicyTask[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  versions: (xs: readonly BrainVersion[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  transitions: (xs: readonly DeploymentTransition[]) =>
    orderBy(xs, (x) => x.createdAt, (x) => x.id),
  conversations: (xs: readonly Conversation[]) => orderBy(xs, (x) => x.startedAt, (x) => x.id),
  messages: (xs: readonly Message[]) =>
    [...xs].sort((a, b) => cmp(a.sequence, b.sequence) || cmp(a.id, b.id)),
  botRuns: (xs: readonly BotRun[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  gapEvents: (xs: readonly GapEvent[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  analysisRuns: (xs: readonly AnalysisRun[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  clusters: (xs: readonly GapCluster[]) => orderBy(xs, () => '', (x) => x.id),
  patches: (xs: readonly Patch[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  approvals: (xs: readonly PatchApproval[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  suites: (xs: readonly EvalSuite[]) => orderBy(xs, () => '', (x) => x.id),
  suiteVersions: (xs: readonly EvalSuiteVersion[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  evalRuns: (xs: readonly EvalRun[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  audit: (xs: readonly AuditEvent[]) => orderBy(xs, (x) => x.createdAt, (x) => x.id),
  usage: (xs: readonly UsageEvent[]) => orderBy(xs, (x) => x.occurredAt, (x) => x.id),
};

// ═══════════════════════════ derivations ═══════════════════════════

/** GapCluster.size is DERIVED, never stored — a stored count can disagree with membership. */
export function clusterSize(c: GapCluster): number {
  return c.memberGapIds.length;
}

/** Behaviour-affecting fields ONLY. Titles and evidence do not change what the bot does. */
export function computeBehaviorHash(p: Pick<Patch, 'proposedArticle' | 'factInputs'>): ContentHash {
  return canonicalHash({ proposedArticle: p.proposedArticle, factInputs: p.factInputs });
}

/**
 * `EvalSuiteVersion.contentHash` SCOPE (normative): exactly the scenario snapshots, nothing
 * else. Not the revision, not the id — so the same scenarios hash identically wherever they
 * appear and "did this run execute THIS content?" is answerable by comparison alone.
 * `planPublishSuiteVersion` refuses any version whose hash does not match this scope, which
 * is what makes an EvalRun's pinned `suiteContentHash` mean something.
 */
export function canonicalSuiteContentHash(scenarios: EvalSuiteVersion['scenarios']): ContentHash {
  return canonicalHash(scenarios);
}

export function isGapReasonCode(code: ReasonCode): code is GapReasonCode {
  return (GAP_REASON_CODES as readonly string[]).includes(code);
}

export function emptyConversationState(): ConversationState {
  return {
    activePlaybookId: null,
    slots: {} as Record<SlotName, string>,
    turnNumber: 0,
    handledObjections: [],
  };
}

/**
 * ConversationState is not stored: it is a fold over the conversation's BotRuns, so it can
 * never disagree with the run log it is supposed to summarise.
 */
export function deriveConversationState(runs: readonly BotRun[]): ConversationState {
  const ordered = order.botRuns(runs);
  if (ordered.length === 0) return emptyConversationState();
  const last = ordered[ordered.length - 1];
  const handled: string[] = [];
  for (const run of ordered) {
    for (const action of run.frame.actions) {
      if (action.kind === 'objection_handled' && !handled.includes(action.label)) {
        handled.push(action.label);
      }
    }
  }
  return {
    activePlaybookId: last.frame.playbookId,
    slots: { ...last.frame.slotsAfter },
    turnNumber: ordered.length,
    handledObjections: handled,
  };
}

// ═══════════════════════════ fact resolution (FROZEN) ═══════════════════════════

/**
 * Among facts with the same key and an accepted status, select those whose
 * [effectiveFrom, effectiveTo) contains `at` — effectiveFrom INCLUSIVE, effectiveTo
 * EXCLUSIVE, null effectiveTo = open-ended. If several match, HIGHEST revision wins.
 */
export function resolveFactAt(
  facts: readonly PolicyFact[],
  key: FactKey,
  at: Iso8601,
  statuses: readonly PolicyFact['status'][]
): PolicyFact | null {
  const t = Date.parse(at);
  let best: PolicyFact | null = null;
  for (const f of facts) {
    if (f.key !== key) continue;
    if (!statuses.includes(f.status)) continue;
    const from = Date.parse(f.effectiveFrom);
    if (!(from <= t)) continue;
    if (f.effectiveTo !== null && !(t < Date.parse(f.effectiveTo))) continue;
    if (best === null || f.revision > best.revision) best = f;
  }
  return best;
}

/** The port's `resolveApprovedFact`: 'approved' only. 'superseded' is historical-query only. */
export function resolveApprovedFactFrom(
  facts: readonly PolicyFact[],
  key: FactKey,
  at: Iso8601
): PolicyFact | null {
  return resolveFactAt(facts, key, at, ['approved']);
}

/** Historical resolution — accepts facts that have since been superseded. */
export function resolveHistoricalFactFrom(
  facts: readonly PolicyFact[],
  key: FactKey,
  at: Iso8601
): PolicyFact | null {
  return resolveFactAt(facts, key, at, ['approved', 'superseded']);
}

export function findFactRow(
  facts: readonly PolicyFact[],
  key: FactKey,
  revision: number
): PolicyFact | null {
  return facts.find((f) => f.key === key && f.revision === revision) ?? null;
}

/**
 * Exact pinned lookup. The valueHash check is the whole point: it detects a same-revision
 * mutation, so callers can report 'hash_mismatch' instead of shipping changed behaviour
 * under an unchanged FactRef.
 */
export function findFactByRef(facts: readonly PolicyFact[], ref: FactRef): PolicyFact | null {
  const row = findFactRow(facts, ref.key, ref.revision);
  if (!row) return null;
  if (row.valueHash !== ref.valueHash) return null;
  return row;
}

// ═══════════════════════════ snapshot integrity ═══════════════════════════

/**
 * The FactSnapshot the fact LEDGER says a manifest should embed for this row.
 *
 * A manifest snapshot is only trustworthy if it is byte-identical to this projection. A
 * hash-only comparison is not enough: a row can be written whose `value` says 30 days while
 * its `valueHash` is the hash of 3,650 days, and a manifest embedding the 3,650-day value
 * with that same hash then passes every hash check on the way to a shopper. Comparing the
 * whole projection closes that, and `planInsertFactRevision` refuses the inconsistent row in
 * the first place.
 *
 * Returns null for a status that may never back a rendered answer.
 */

/**
 * True when `valueHash` actually describes `value`.
 *
 * The accepted scopes are the runtime's (`valueHashScopes`), imported rather than
 * re-derived so the store and the renderer cannot disagree about what a valid pinned hash
 * is. That function reads only {factId, key, revision, value}, so a draft fact — whose
 * provenance may be 'unknown' and therefore not a legal FactSnapshot — is projected
 * structurally for the check.
 */
export function isFactValueHashConsistent(fact: PolicyFact): boolean {
  const probe = {
    factId: fact.id,
    key: fact.key,
    revision: fact.revision,
    value: fact.value,
    valueHash: fact.valueHash,
    provenance: fact.provenance,
  } as FactSnapshot;
  return valueHashScopes(probe).includes(fact.valueHash);
}


// ═══════════════════════════ audit ═══════════════════════════

function auditEvent(
  ctx: PlanContext,
  args: {
    action: string;
    objectType: string;
    objectId: string;
    before: unknown;
    after: unknown;
    meta?: Record<string, unknown>;
  }
): AuditEvent {
  return {
    id: ctx.nextId('aud'),
    workspaceId: ctx.context.workspaceId,
    actor: ctx.context.actor.id,
    action: args.action,
    objectType: args.objectType,
    objectId: args.objectId,
    beforeHash: args.before === null || args.before === undefined ? null : canonicalHash(args.before),
    afterHash: args.after === null || args.after === undefined ? null : canonicalHash(args.after),
    meta: args.meta ?? {},
    createdAt: ctx.now(),
  };
}

// ═══════════════════════════ idempotency ═══════════════════════════

type ReplayLookup =
  | { kind: 'fresh'; requestHash: ContentHash }
  | { kind: 'replayed'; outcome: StoredOutcome }
  | { kind: 'conflict'; message: string };

function lookupReplay(
  records: readonly IdempotencyRecord[],
  command: string,
  key: IdempotencyKey,
  request: unknown
): ReplayLookup {
  const requestHash = canonicalHash({ command, request });
  const existing = records.find((r) => r.key === key);
  if (!existing) return { kind: 'fresh', requestHash };
  if (existing.command !== command || existing.requestHash !== requestHash) {
    return {
      kind: 'conflict',
      message: `idempotency key '${key}' was already used by '${existing.command}' with a different payload`,
    };
  }
  return { kind: 'replayed', outcome: existing.outcome };
}

/** Replays the frozen outcome. A replayed FAILURE is returned as that same failure. */
function replayed<T>(outcome: StoredOutcome): Planned<T> {
  if (outcome.ok) return { ok: true, value: outcome.value as T, writes: [], replayed: true };
  return outcome.detail !== undefined
    ? { ok: false, code: outcome.code, message: outcome.message, detail: outcome.detail }
    : { ok: false, code: outcome.code, message: outcome.message };
}

function idempotencyWrite(
  ctx: PlanContext,
  command: string,
  key: IdempotencyKey,
  requestHash: ContentHash,
  outcome: StoredOutcome
): Write {
  const record: IdempotencyRecord = {
    key,
    command,
    requestHash,
    outcome,
    createdAt: ctx.now(),
  };
  return w('idempotency', record);
}

/** Records a SUCCESS and returns it. */
function commit<T>(
  ctx: PlanContext,
  command: string,
  key: IdempotencyKey,
  requestHash: ContentHash,
  value: T,
  writes: Write[]
): Planned<T> {
  return {
    ok: true,
    value,
    writes: [...writes, idempotencyWrite(ctx, command, key, requestHash, { ok: true, value })],
  };
}

/**
 * Records a FAILURE and returns it. The command is now spent: a replay returns this same
 * failure rather than re-attempting against a world that may since have changed.
 */
function reject<T>(
  ctx: PlanContext,
  command: string,
  key: IdempotencyKey,
  requestHash: ContentHash,
  code: OpErrorCode,
  message: string,
  detail?: unknown
): Planned<T> {
  const outcome: StoredOutcome =
    detail === undefined ? { ok: false, code, message } : { ok: false, code, message, detail };
  return {
    ...outcome,
    writes: [idempotencyWrite(ctx, command, key, requestHash, outcome)],
  };
}

// ═══════════════════════════ insert-only planners ═══════════════════════════

export function planInsertFactRevision(
  t: Tables,
  fact: PolicyFact,
  ctx: PlanContext
): Planned<PolicyFact> {
  const denied = forbidden<PolicyFact>(ctx, 'insertFactRevision');
  if (denied) return denied;
  if (fact.workspaceId !== ctx.context.workspaceId) {
    return fail('invalid', 'fact belongs to a different workspace');
  }
  // A row whose valueHash does not describe its own value is the root of the whole
  // fabricated-citation class of attack: everything downstream compares hashes, so an
  // inconsistent row launders an arbitrary value through every later check.
  if (!isFactValueHashConsistent(fact)) {
    return fail(
      'invalid',
      `fact (${fact.key}, revision ${fact.revision}) has a valueHash that does not describe its value`
    );
  }
  const existing = findFactRow(t.facts, fact.key, fact.revision);
  if (existing) {
    return fail(
      'immutable',
      `fact (${fact.key}, revision ${fact.revision}) already exists and is insert-only`
    );
  }
  return {
    ok: true,
    value: fact,
    writes: [
      w('facts', fact),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'fact.insert',
          objectType: 'PolicyFact',
          objectId: fact.id,
          before: null,
          after: fact,
          meta: { key: fact.key, revision: fact.revision },
        })
      ),
    ],
  };
}

export function planInsertSource(
  t: Tables,
  source: ProvenanceSource,
  ctx: PlanContext
): Planned<ProvenanceSource> {
  const denied = forbidden<ProvenanceSource>(ctx, 'insertSource');
  if (denied) return denied;
  if (t.sources.some((s) => s.id === source.id)) {
    return fail('immutable', `source ${source.id} already exists`);
  }
  return {
    ok: true,
    value: source,
    writes: [
      w('sources', source),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'source.insert',
          objectType: 'ProvenanceSource',
          objectId: source.id,
          before: null,
          after: source,
        })
      ),
    ],
  };
}

export function planUpsertPolicyTask(
  t: Tables,
  task: PolicyTask,
  ctx: PlanContext
): Planned<PolicyTask> {
  const denied = forbidden<PolicyTask>(ctx, 'upsertPolicyTask');
  if (denied) return denied;
  const before = t.policyTasks.find((x) => x.id === task.id) ?? null;
  return {
    ok: true,
    value: task,
    writes: [
      w('policyTasks', task),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'policy_task.upsert',
          objectType: 'PolicyTask',
          objectId: task.id,
          before,
          after: task,
        })
      ),
    ],
  };
}

export function planInsertVersion(
  t: Tables,
  version: BrainVersion,
  ctx: PlanContext
): Planned<BrainVersion> {
  const denied = forbidden<BrainVersion>(ctx, 'insertVersion');
  if (denied) return denied;
  if (t.versions.some((v) => v.id === version.id)) {
    return fail('immutable', `version ${version.id} already exists and is insert-only`);
  }
  // A BrainVersion is the unit a conversation pins and a promotion swaps in, so a manifest
  // that does not hash to its own manifestHash must never enter storage at all.
  const recomputed = canonicalHash(version.manifest);
  if (recomputed !== version.manifestHash) {
    return fail(
      'invalid',
      `version ${version.id} manifestHash is ${version.manifestHash} but its manifest hashes to ${recomputed}`
    );
  }
  return {
    ok: true,
    value: version,
    writes: [
      w('versions', version),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'version.insert',
          objectType: 'BrainVersion',
          objectId: version.id,
          before: null,
          after: version,
        })
      ),
    ],
  };
}

export function planStartConversation(
  t: Tables,
  conversation: Conversation,
  ctx: PlanContext
): Planned<Conversation> {
  const denied = forbidden<Conversation>(ctx, 'startConversation');
  if (denied) return denied;
  if (t.conversations.some((c) => c.id === conversation.id)) {
    return fail('immutable', `conversation ${conversation.id} already exists`);
  }
  return {
    ok: true,
    value: conversation,
    writes: [
      w('conversations', conversation),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'conversation.start',
          objectType: 'Conversation',
          objectId: conversation.id,
          before: null,
          after: conversation,
        })
      ),
    ],
  };
}

/** Result identity inside a run: one row per (variant, scenario). */
function resultKey(variant: EvalResult['variant'], scenario: ScenarioId): string {
  return `${variant} ${scenario}`;
}

/**
 * An EvalRun is the evidence a promotion rests on, so EVERYTHING a caller supplies about it
 * is a CLAIM — including the per-scenario `passed` flags the summary is derived from.
 *
 * Recomputing the summary from those flags proves only internal consistency, and internal
 * consistency is free to fabricate: invent `passed: true` for every scenario, derive a
 * matching partition and summaryHash, obtain an approval that signs it, and promote. So the
 * store does not verify the arithmetic — it RE-EXECUTES the run.
 *
 * `runEval` is the same function the eval surface calls: pure, synchronous and deterministic
 * over (immutable manifest snapshot, pinned overlay, frozen suite). Running it here therefore
 * costs a transaction nothing it may not spend, and it turns "these are the results" from
 * something the store is told into something the store observed. The RECOMPUTED run is what
 * gets stored; the caller's copy is only ever compared against it.
 *
 * (Direction of dependency: core/evals does not import the store, so this is acyclic. Do NOT
 * reach for core/patches here — that direction is a cycle.)
 */
export function planInsertEvalRun(t: Tables, run: EvalRun, ctx: PlanContext): Planned<EvalRun> {
  const denied = forbidden<EvalRun>(ctx, 'insertEvalRun');
  if (denied) return denied;

  if (t.evalRuns.some((r) => r.id === run.id)) {
    return fail('immutable', `eval run ${run.id} already exists and is insert-only`);
  }
  if (run.workspaceId !== ctx.context.workspaceId || run.botId !== ctx.context.botId) {
    return fail(
      'invalid',
      `eval run ${run.id} belongs to workspace ${run.workspaceId} / bot ${run.botId}, not ${ctx.context.workspaceId} / ${ctx.context.botId}`
    );
  }

  // The summary hash binds the CURRENT engine, so a run claiming another engine would
  // carry a hash that does not describe it — and could not be reproduced here anyway.
  if (canonicalHash(run.engine) !== canonicalHash(ENGINE)) {
    return fail('invalid', `eval run ${run.id} was produced by a different engine version`);
  }

  // The suite is the published, frozen one — not a scenario list the run brought with it.
  // A run that simply omits a scenario cannot hide it, because the suite decides what runs.
  const suiteVersion = t.suiteVersions.find((v) => v.id === run.suiteVersionId) ?? null;
  if (!suiteVersion) {
    return fail(
      'invalid',
      `eval run ${run.id} names suite version ${run.suiteVersionId}, which has not been published in this workspace — an unpublished suite cannot be re-executed, so the run cannot be verified`
    );
  }
  if (suiteVersion.contentHash !== run.suiteContentHash) {
    return fail(
      'invalid',
      `eval run ${run.id} claims suite content hash ${run.suiteContentHash}, but suite version ${run.suiteVersionId} is ${suiteVersion.contentHash}`
    );
  }

  const overlay = t.overlays[0];
  if (!overlay) return fail('not_found', 'revocation overlay missing');

  // Both variants must be reproducible RIGHT NOW: the versions are immutable, but the
  // overlay is live, so a run pinned to a superseded generation is a run this transaction
  // cannot reproduce — and an unreproducible run is not evidence.
  const variant = (
    label: 'base' | 'candidate',
    ref: RuntimeSnapshotRef
  ): { version: BrainVersion } | { error: string } => {
    const version = t.versions.find((v) => v.id === ref.versionId) ?? null;
    if (!version) return { error: `its ${label} version ${ref.versionId} is not in this store` };
    if (version.manifestHash !== ref.manifestHash) {
      return {
        error: `its ${label} snapshot pins manifest hash ${ref.manifestHash}, but version ${ref.versionId} is ${version.manifestHash}`,
      };
    }
    if (ref.overlayGeneration !== overlay.generation) {
      return {
        error: `its ${label} snapshot pins overlay generation ${ref.overlayGeneration}, but the live overlay is at generation ${overlay.generation}, so the run cannot be reproduced`,
      };
    }
    return { version };
  };

  const base = variant('base', run.base);
  if ('error' in base) return fail('invalid', `eval run ${run.id} cannot be verified: ${base.error}`);
  let candidateVersion: BrainVersion | null = null;
  if (run.candidate !== null) {
    const cand = variant('candidate', run.candidate);
    if ('error' in cand) {
      return fail('invalid', `eval run ${run.id} cannot be verified: ${cand.error}`);
    }
    candidateVersion = cand.version;
  }

  // ── the actual re-execution ──
  let recomputed: EvalRun;
  try {
    recomputed = runEval({
      id: run.id,
      workspaceId: ctx.context.workspaceId,
      botId: ctx.context.botId,
      base: {
        versionId: base.version.id,
        manifest: base.version.manifest,
        manifestHash: base.version.manifestHash,
        overlay,
      },
      candidate: candidateVersion
        ? {
            versionId: candidateVersion.id,
            manifest: candidateVersion.manifest,
            manifestHash: candidateVersion.manifestHash,
            overlay,
          }
        : null,
      suiteVersion,
      patchId: run.patchId,
      patchRevision: run.patchRevision,
      createdAt: run.createdAt,
    });
  } catch (error) {
    // A manifest the runtime refuses is a compile defect of the version, not a verdict.
    if (error instanceof RuntimeManifestError) {
      return fail('invalid', `eval run ${run.id} cannot be executed: ${error.message}`);
    }
    throw error;
  }

  // Per-scenario first, so the message names the scenario a reader has to go look at.
  const claimed = new Map(
    run.results.map((r) => [resultKey(r.variant, r.scenarioId), r] as const)
  );
  for (const expected of recomputed.results) {
    const key = resultKey(expected.variant, expected.scenarioId);
    const supplied = claimed.get(key);
    if (!supplied) {
      return fail(
        'invalid',
        `eval run ${run.id} has no ${expected.variant} result for scenario ${expected.scenarioId}, which the suite contains and which the store re-executed`
      );
    }
    if (supplied.passed !== expected.passed) {
      return fail(
        'invalid',
        `eval run ${run.id} claims scenario ${expected.scenarioId} (${expected.variant}) ${
          supplied.passed ? 'passed' : 'failed'
        }, but re-executing the frozen suite against the pinned snapshot says it ${
          expected.passed ? 'passes' : 'fails'
        }`
      );
    }
    claimed.delete(key);
  }
  const extra = [...claimed.values()][0];
  if (extra) {
    return fail(
      'invalid',
      `eval run ${run.id} carries a ${extra.variant} result for scenario ${extra.scenarioId}, which suite version ${suiteVersion.id} does not contain`
    );
  }

  if (canonicalHash(run.summary) !== canonicalHash(recomputed.summary)) {
    return fail('invalid', `eval run ${run.id} summary is not what re-executing the suite produced`, {
      recomputed: recomputed.summary,
      claimed: run.summary,
    });
  }
  if (run.summaryHash !== recomputed.summaryHash) {
    return fail(
      'invalid',
      `eval run ${run.id} summaryHash is ${run.summaryHash} but the re-executed run hashes to ${recomputed.summaryHash}`
    );
  }

  return {
    ok: true,
    value: recomputed,
    writes: [
      // The RECOMPUTED run, never the supplied one: what is stored is what the store saw.
      w('evalRuns', recomputed),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'eval_run.insert',
          objectType: 'EvalRun',
          objectId: recomputed.id,
          before: null,
          after: recomputed,
          meta: { suiteVersionId: suiteVersion.id, reExecuted: true },
        })
      ),
      w('usage', {
        id: ctx.nextId('use'),
        workspaceId: ctx.context.workspaceId,
        eventType: 'eval_run' as const,
        quantity: 1,
        sourceType: 'EvalRun',
        sourceId: run.id,
        occurredAt: ctx.now(),
      }),
    ],
  };
}

/**
 * Publishing is what makes a suite THE gate, so a published suite version has to be three
 * things at once, and none of them may be taken on trust:
 *
 *  • ITS OWN. `contentHash` must describe these exact scenarios. Otherwise "the frozen
 *    suite" freezes nothing: a run pins the hash, the hash names a scenario set nobody can
 *    check, and the audit trail points at content that was never executed.
 *  • WORTH RUNNING. `validateSuite` rejects the empty suite and the vacuous scenario — a
 *    scenario that asserts nothing PASSES, so a suite of them is a green board that checked
 *    nothing, which is worse than a red one because it is confident.
 *  • THE NEXT ONE. Revisions are consecutive from 1, so the version history of the gate is a
 *    chain rather than a set, and "which suite superseded which" is never a guess.
 */
export function planPublishSuiteVersion(
  t: Tables,
  version: EvalSuiteVersion,
  ctx: PlanContext
): Planned<EvalSuiteVersion> {
  const denied = forbidden<EvalSuiteVersion>(ctx, 'publishSuiteVersion');
  if (denied) return denied;

  if (t.suiteVersions.some((v) => v.id === version.id)) {
    return fail('immutable', `suite version ${version.id} already exists and is insert-only`);
  }
  if (version.workspaceId !== ctx.context.workspaceId) {
    return fail(
      'invalid',
      `suite version ${version.id} belongs to workspace ${version.workspaceId}, not ${ctx.context.workspaceId}`
    );
  }
  const recomputed = canonicalSuiteContentHash(version.scenarios);
  if (version.contentHash !== recomputed) {
    return fail(
      'invalid',
      `suite version ${version.id} contentHash is ${version.contentHash} but its scenarios hash to ${recomputed}`
    );
  }
  const problems = validateSuite(version);
  if (problems.length > 0) {
    const first = problems[0];
    return fail(
      'invalid',
      `suite version ${version.id} is not worth running: ${first.code} — ${first.message}`,
      problems
    );
  }

  // CONTRACT GAP: WorkspaceStore has no createSuite command, so the first published version
  // of a suite brings the EvalSuite row into existence. `name` is not derivable from an
  // EvalSuiteVersion, so it defaults to the suite id until a real create command exists.
  const suite = t.suites.find((s) => s.id === version.suiteId) ?? null;
  const current = suite
    ? t.suiteVersions.find((v) => v.id === suite.currentVersionId) ?? null
    : null;
  const expectedRevision = current ? current.revision + 1 : 1;
  if (version.revision !== expectedRevision) {
    return fail(
      'invalid',
      current
        ? `suite version ${version.id} claims revision ${version.revision}, but suite ${version.suiteId} is at revision ${current.revision}, so the next one is ${expectedRevision}`
        : `suite version ${version.id} claims revision ${version.revision}, but it is the first version of suite ${version.suiteId}, which must be revision 1`
    );
  }
  const nextSuite: EvalSuite = suite
    ? { ...suite, currentVersionId: version.id as SuiteVersionId }
    : {
        id: version.suiteId,
        workspaceId: version.workspaceId,
        botId: ctx.context.botId,
        name: String(version.suiteId),
        currentVersionId: version.id as SuiteVersionId,
      };
  return {
    ok: true,
    value: version,
    writes: [
      w('suiteVersions', version),
      w('suites', nextSuite),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'suite_version.publish',
          objectType: 'EvalSuiteVersion',
          objectId: version.id,
          before: suite,
          after: nextSuite,
        })
      ),
    ],
  };
}

export function planPutApproval(
  t: Tables,
  incoming: PatchApproval,
  ctx: PlanContext
): Planned<PatchApproval> {
  const denied = forbidden<PatchApproval>(ctx, 'putApproval');
  if (denied) return denied;
  if (!t.patches.some((p) => p.id === incoming.patchId)) {
    return fail('not_found', `patch ${incoming.patchId} not found`);
  }
  // WHO approved is established by the caller's identity, never by the payload. A signature
  // you can address to someone else is not a signature.
  const approval: PatchApproval = {
    ...incoming,
    workspaceId: ctx.context.workspaceId,
    actor: ctx.context.actor.id,
  };
  const existing = t.approvals.find((a) => a.id === approval.id);
  if (existing) {
    // An approval is signed evidence. Rewriting one under the same id would let a stale
    // decision be laundered into a fresh-looking one, so identical content is a no-op and
    // anything else is rejected.
    if (canonicalHash(existing) === canonicalHash(approval)) {
      return { ok: true, value: existing, writes: [] };
    }
    return fail('immutable', `approval ${approval.id} already exists with different content`);
  }
  return {
    ok: true,
    value: approval,
    writes: [
      w('approvals', approval),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'patch.approve',
          objectType: 'PatchApproval',
          objectId: approval.id,
          before: null,
          after: approval,
          meta: { patchId: approval.patchId, decision: approval.decision },
        })
      ),
    ],
  };
}

// ═══════════════════════════ patches ═══════════════════════════

export function planCreatePatch(t: Tables, patch: Patch, ctx: PlanContext): Planned<Patch> {
  const denied = forbidden<Patch>(ctx, 'createPatch');
  if (denied) return denied;
  if (t.patches.some((p) => p.id === patch.id)) {
    return fail('immutable', `patch ${patch.id} already exists`);
  }
  // behaviorHash is always derived, so it cannot be set inconsistently by a caller.
  const stored: Patch = { ...patch, behaviorHash: computeBehaviorHash(patch) };
  return {
    ok: true,
    value: stored,
    writes: [
      w('patches', stored),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'patch.create',
          objectType: 'Patch',
          objectId: stored.id,
          before: null,
          after: stored,
        })
      ),
    ],
  };
}

/**
 * Optimistic concurrency. Bumping the revision is what INVALIDATES prior approvals and
 * eval runs, because both sign a specific revision — so identity, tenancy and provenance
 * fields are pinned here and cannot be rewritten by `mutate`.
 */
export function planUpdatePatch(
  t: Tables,
  input: { patchId: PatchId; expectedRevision: number; mutate: (current: Patch) => Patch },
  ctx: PlanContext
): Planned<Patch> {
  const denied = forbidden<Patch>(ctx, 'updatePatch');
  if (denied) return denied;
  const current = t.patches.find((p) => p.id === input.patchId);
  if (!current) return fail('not_found', `patch ${input.patchId} not found`);
  if (current.revision !== input.expectedRevision) {
    return fail(
      'conflict',
      `patch ${input.patchId} is at revision ${current.revision}, expected ${input.expectedRevision}`
    );
  }
  const mutated = input.mutate(structuredClone(current));
  const next: Patch = {
    ...mutated,
    id: current.id,
    workspaceId: current.workspaceId,
    botId: current.botId,
    createdAt: current.createdAt,
    createdBy: current.createdBy,
    revision: current.revision + 1,
    behaviorHash: computeBehaviorHash(mutated),
  };
  return {
    ok: true,
    value: next,
    writes: [
      w('patches', next),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'patch.update',
          objectType: 'Patch',
          objectId: next.id,
          before: current,
          after: next,
          meta: { fromRevision: current.revision, toRevision: next.revision },
        })
      ),
    ],
  };
}

// ═══════════════════════════ gaps & analysis ═══════════════════════════

/**
 * Insert-only. An AnalysisRun's includedGapIds and its clusters' membership are frozen the
 * moment they are written: reclustering creates a NEW AnalysisRun, it never rewrites history.
 */
export function planSaveAnalysis(
  t: Tables,
  run: AnalysisRun,
  clusters: readonly GapCluster[],
  ctx: PlanContext
): Planned<AnalysisRun> {
  const denied = forbidden<AnalysisRun>(ctx, 'saveAnalysis');
  if (denied) return denied;
  if (t.analysisRuns.some((r) => r.id === run.id)) {
    return fail('immutable', `analysis run ${run.id} already exists and is insert-only`);
  }
  for (const c of clusters) {
    if (t.clusters.some((x) => x.id === c.id)) {
      return fail('immutable', `cluster ${c.id} already exists and is insert-only`);
    }
    if (c.analysisRunId !== run.id) {
      return fail('invalid', `cluster ${c.id} does not belong to analysis run ${run.id}`);
    }
  }
  const writes: Write[] = [w('analysisRuns', run)];
  for (const c of clusters) writes.push(w('clusters', c));
  writes.push(
    w(
      'audit',
      auditEvent(ctx, {
        action: 'analysis.save',
        objectType: 'AnalysisRun',
        objectId: run.id,
        before: null,
        after: { run, clusters },
        meta: { clusterCount: clusters.length, gapCount: run.includedGapIds.length },
      })
    )
  );
  writes.push(
    w('usage', {
      id: ctx.nextId('use'),
      workspaceId: ctx.context.workspaceId,
      eventType: 'conversation_analyzed' as const,
      quantity: run.includedGapIds.length,
      sourceType: 'AnalysisRun',
      sourceId: run.id,
      occurredAt: ctx.now(),
    })
  );
  return { ok: true, value: run, writes };
}

/** A STATUS TRANSITION ONLY — identity, membership and labels are carried over verbatim. */
export function planSetClusterStatus(
  t: Tables,
  id: ClusterId,
  status: GapCluster['status'],
  ctx: PlanContext
): Planned<GapCluster> {
  const denied = forbidden<GapCluster>(ctx, 'setClusterStatus');
  if (denied) return denied;
  const current = t.clusters.find((c) => c.id === id);
  if (!current) return fail('not_found', `cluster ${id} not found`);
  const next: GapCluster = { ...current, status };
  return {
    ok: true,
    value: next,
    writes: [
      w('clusters', next),
      w(
        'audit',
        auditEvent(ctx, {
          action: 'cluster.set_status',
          objectType: 'GapCluster',
          objectId: id,
          before: current,
          after: next,
          meta: { fromStatus: current.status, toStatus: status },
        })
      ),
    ],
  };
}

// ═══════════════════════════ chat turn ═══════════════════════════

export interface RecordChatTurnInput {
  conversationId: ConversationId;
  shopperText: string;
  /**
   * OPTIONAL, and never trusted. Supplied by a caller that already rendered an optimistic
   * turn; the store recomputes all three from the pinned snapshot and rejects a mismatch
   * with 'precondition_failed'. A caller therefore cannot persist a frame the runtime would
   * not have produced — which is what makes "no unauthorised claim reaches a shopper" a
   * property of the STORE rather than of caller discipline.
   */
  frame?: DecisionFrame;
  snapshot?: RuntimeSnapshotRef;
  stateAfter?: ConversationState;
  idempotencyKey: IdempotencyKey;
}

export interface RecordChatTurnResult {
  botRun: BotRun;
  gap: GapEvent | null;
  messages: Message[];
}

/**
 * ATOMIC, IDEMPOTENT, and AUTHORITATIVE. Six rows in one transaction: shopper Message, bot
 * Message, BotRun, GapEvent (iff the reason code is a gap code), AuditEvent, UsageEvent.
 *
 * The store DECIDES the turn rather than recording a caller's account of it. It loads the
 * conversation's pinned BrainVersion and the live RevocationOverlay inside the same
 * transaction and runs the deterministic runtime between the reads and the writes. Two
 * things follow that could not be guaranteed otherwise:
 *
 *  • Shopper-visible text is whatever the TRUSTED RENDERER produced from approved copy and
 *    authorised facts. There is no path by which a caller persists arbitrary prose, a
 *    fabricated citation, or an answer whose fact has been revoked.
 *  • A revocation cannot race the turn. If a caller pinned overlay generation N and a
 *    revocation has since committed at N+1, the turn is rejected with 'conflict' instead of
 *    recording an answer the overlay no longer permits.
 *
 * Calling runTurn here is safe inside an IndexedDB transaction precisely because it is pure
 * and SYNCHRONOUS — it awaits nothing, so the transaction cannot auto-commit underneath it.
 * Keep it that way.
 *
 * The STORE also assigns Message.sequence. A caller-supplied sequence is exactly how a
 * replay ends up duplicating a turn under a new number, so the caller is not given the option.
 */
export function planRecordChatTurn(
  t: Tables,
  input: RecordChatTurnInput,
  ctx: PlanContext
): Planned<RecordChatTurnResult> {
  const denied = forbidden<RecordChatTurnResult>(ctx, 'recordChatTurn');
  if (denied) return denied;
  const COMMAND = 'recordChatTurn';
  // Request identity is the AUTHORITATIVE input only. The optional frame/snapshot/stateAfter
  // are an optimistic-UI claim to be verified, not part of what makes this turn this turn.
  const request = {
    conversationId: input.conversationId,
    shopperText: input.shopperText,
  };
  const replay = lookupReplay(t.idempotency, COMMAND, input.idempotencyKey, request);
  if (replay.kind === 'conflict') return fail('conflict', replay.message);
  if (replay.kind === 'replayed') return replayed<RecordChatTurnResult>(replay.outcome);
  const { requestHash } = replay;
  const no = (code: OpErrorCode, message: string, detail?: unknown) =>
    reject<RecordChatTurnResult>(ctx, COMMAND, input.idempotencyKey, requestHash, code, message, detail);

  const conversation = t.conversations.find((c) => c.id === input.conversationId);
  if (!conversation) return no('not_found', `conversation ${input.conversationId} not found`);

  const version = t.versions.find((v) => v.id === conversation.assignedVersionId);
  if (!version) {
    return no(
      'precondition_failed',
      `conversation ${input.conversationId} is pinned to version ${conversation.assignedVersionId}, which is not in this store`
    );
  }
  const overlay = t.overlays[0];
  if (!overlay) return no('not_found', 'revocation overlay missing');

  // Defence in depth for rows written before insertVersion validated this.
  const recomputed = canonicalHash(version.manifest);
  if (recomputed !== version.manifestHash) {
    return no(
      'precondition_failed',
      `pinned version ${version.id} manifestHash is ${version.manifestHash} but its manifest hashes to ${recomputed}`
    );
  }

  const snapshot: RuntimeSnapshotRef = {
    versionId: version.id,
    manifestHash: version.manifestHash,
    overlayGeneration: overlay.generation,
  };

  if (input.snapshot) {
    if (input.snapshot.versionId !== snapshot.versionId) {
      return no(
        'precondition_failed',
        `caller pinned version ${input.snapshot.versionId}, but conversation ${input.conversationId} is assigned ${snapshot.versionId}`
      );
    }
    if (input.snapshot.manifestHash !== snapshot.manifestHash) {
      return no(
        'precondition_failed',
        `caller pinned manifest hash ${input.snapshot.manifestHash}, stored version is ${snapshot.manifestHash}`
      );
    }
    if (input.snapshot.overlayGeneration !== snapshot.overlayGeneration) {
      // A revocation landed between the caller's turn and this write.
      return no(
        'conflict',
        `caller ran against overlay generation ${input.snapshot.overlayGeneration}, but the overlay is now at ${snapshot.overlayGeneration}`
      );
    }
  }

  const priorMessages = order.messages(
    t.messages.filter((m) => m.conversationId === input.conversationId)
  );
  const maxSequence = priorMessages.reduce((acc, m) => Math.max(acc, m.sequence), 0);
  const stateBefore = deriveConversationState(
    t.botRuns.filter((r) => r.conversationId === input.conversationId)
  );

  let output;
  try {
    output = runTurn({
      manifest: version.manifest,
      overlay,
      stateBefore,
      shopperMessage: input.shopperText,
      // Excludes the current message, which is not written yet.
      history: priorMessages.map((m) => ({ role: m.role, text: m.text })),
    });
  } catch (error) {
    // A structurally unusable manifest is a compile defect of the BrainVersion, not a
    // conversational outcome. Surface it as a rejection rather than an exception so the
    // store stays a total function and nothing is written.
    if (error instanceof RuntimeManifestError) {
      return no('invalid', `pinned version ${version.id} is not runnable: ${error.message}`);
    }
    throw error;
  }

  const frame = output.frame;

  /*
   * A bot message with no text is a shopper being silently ignored. The runtime currently
   * returns an empty renderedText (rather than throwing) when the pinned manifest carries no
   * approved copy for the role it needs, so the store refuses to persist that turn: an
   * abstention the merchant never wrote words for is a manifest defect, not a conversation.
   */
  if (frame.renderedText.trim() === '') {
    return no(
      'invalid',
      `pinned version ${version.id} produced an empty reply for reason '${frame.reasonCode}' — its manifest is missing approved copy for that outcome`
    );
  }

  // The caller's optimistic account must match what the runtime actually decided.
  if (input.frame && canonicalHash(input.frame) !== canonicalHash(frame)) {
    return no(
      'precondition_failed',
      'the supplied frame is not what the runtime produced for this snapshot and message',
      { expectedRenderedText: frame.renderedText, expectedReasonCode: frame.reasonCode }
    );
  }
  if (input.stateAfter && canonicalHash(input.stateAfter) !== canonicalHash(output.stateAfter)) {
    return no(
      'precondition_failed',
      'the supplied stateAfter is not what the runtime produced for this snapshot and message',
      { expected: output.stateAfter }
    );
  }

  const at = ctx.now();
  const shopperMessage: Message = {
    id: messageId(ctx.nextId('msg')),
    workspaceId: ctx.context.workspaceId,
    conversationId: input.conversationId,
    sequence: maxSequence + 1,
    role: 'shopper',
    text: input.shopperText,
    createdAt: at,
  };
  const botMessage: Message = {
    id: messageId(ctx.nextId('msg')),
    workspaceId: ctx.context.workspaceId,
    conversationId: input.conversationId,
    sequence: maxSequence + 2,
    role: 'bot',
    // Trusted-renderer output, never caller text.
    text: frame.renderedText,
    createdAt: at,
  };
  const botRun: BotRun = {
    id: botRunId(ctx.nextId('run')),
    workspaceId: ctx.context.workspaceId,
    botId: ctx.context.botId,
    conversationId: input.conversationId,
    inputMessageId: shopperMessage.id,
    outputMessageId: botMessage.id,
    snapshot,
    frame,
    createdAt: at,
  };

  const gap: GapEvent | null = isGapReasonCode(frame.reasonCode)
    ? {
        id: gapId(ctx.nextId('gap')),
        workspaceId: ctx.context.workspaceId,
        botId: ctx.context.botId,
        conversationId: input.conversationId,
        botRunId: botRun.id,
        versionId: snapshot.versionId,
        question: input.shopperText,
        reasonCode: frame.reasonCode,
        topScore: frame.retrieval.topScore,
        threshold: frame.retrieval.threshold,
        createdAt: at,
      }
    : null;

  const result: RecordChatTurnResult = {
    botRun,
    gap,
    messages: [shopperMessage, botMessage],
  };

  const writes: Write[] = [
    w('messages', shopperMessage),
    w('messages', botMessage),
    w('botRuns', botRun),
  ];
  if (gap) writes.push(w('gapEvents', gap));
  writes.push(
    w(
      'audit',
      auditEvent(ctx, {
        action: 'chat.turn',
        objectType: 'BotRun',
        objectId: botRun.id,
        before: null,
        after: botRun,
        meta: {
          conversationId: input.conversationId,
          reasonCode: frame.reasonCode,
          gapId: gap?.id ?? null,
        },
      })
    )
  );
  writes.push(
    w('usage', {
      id: ctx.nextId('use'),
      workspaceId: ctx.context.workspaceId,
      eventType: 'chat_turn' as const,
      quantity: 1,
      sourceType: 'BotRun',
      sourceId: botRun.id,
      occurredAt: at,
    })
  );

  return commit(ctx, COMMAND, input.idempotencyKey, requestHash, result, writes);
}

// ═══════════════════════════ revocation ═══════════════════════════

export function planRevokeFact(
  t: Tables,
  input: { factId: FactId; expectedOverlayGeneration: number; idempotencyKey: IdempotencyKey },
  ctx: PlanContext
): Planned<RevocationOverlay> {
  const denied = forbidden<RevocationOverlay>(ctx, 'revokeFact');
  if (denied) return denied;
  const COMMAND = 'revokeFact';
  const request = {
    factId: input.factId,
    expectedOverlayGeneration: input.expectedOverlayGeneration,
  };
  const replay = lookupReplay(t.idempotency, COMMAND, input.idempotencyKey, request);
  if (replay.kind === 'conflict') return fail('conflict', replay.message);
  if (replay.kind === 'replayed') return replayed<RevocationOverlay>(replay.outcome);
  const { requestHash } = replay;
  const no = (code: OpErrorCode, message: string, detail?: unknown) =>
    reject<RevocationOverlay>(ctx, COMMAND, input.idempotencyKey, requestHash, code, message, detail);

  const overlay = t.overlays[0];
  if (!overlay) return no('not_found', 'revocation overlay missing');
  if (overlay.generation !== input.expectedOverlayGeneration) {
    return no(
      'conflict',
      `overlay is at generation ${overlay.generation}, expected ${input.expectedOverlayGeneration}`
    );
  }
  if (!t.facts.some((f) => f.id === input.factId)) {
    return no('not_found', `fact ${input.factId} not found`);
  }

  const revoked = overlay.revokedFactIds.includes(input.factId)
    ? [...overlay.revokedFactIds]
    : [...overlay.revokedFactIds, input.factId];
  const next: RevocationOverlay = {
    generation: overlay.generation + 1,
    revokedFactIds: revoked,
    updatedAt: ctx.now(),
  };
  return commit(ctx, COMMAND, input.idempotencyKey, requestHash, next, [
    w('overlays', next),
    w(
      'audit',
      auditEvent(ctx, {
        action: 'fact.revoke',
        objectType: 'RevocationOverlay',
        objectId: OVERLAY_KEY,
        before: overlay,
        after: next,
        meta: { factId: input.factId },
      })
    ),
  ]);
}

// ═══════════════════════════ deployment ═══════════════════════════

export interface DeploymentCommandInput {
  candidateVersionId: VersionId;
  expectedGeneration: number;
  idempotencyKey: IdempotencyKey;
}

function check(name: string, passed: boolean, detail: string): PreflightCheck {
  return { name, passed, detail };
}

const NOT_EVALUATED = 'not evaluated — an earlier check failed';

function candidateChecks(
  t: { versions: readonly BrainVersion[] },
  candidateVersionId: VersionId,
  ctx: PlanContext
): { version: BrainVersion | null; checks: PreflightCheck[]; code: OpErrorCode | null } {
  const version = t.versions.find((v) => v.id === candidateVersionId) ?? null;
  if (!version) {
    return {
      version: null,
      checks: [check('candidate_exists', false, `version ${candidateVersionId} not found`)],
      code: 'not_found',
    };
  }
  const belongs =
    version.workspaceId === ctx.context.workspaceId && version.botId === ctx.context.botId;
  return {
    version,
    checks: [
      check('candidate_exists', true, `version ${candidateVersionId} found`),
      check(
        'candidate_belongs_to_bot',
        belongs,
        belongs
          ? 'candidate belongs to this workspace and bot'
          : `candidate belongs to workspace ${version.workspaceId} / bot ${version.botId}`
      ),
    ],
    code: belongs ? null : 'precondition_failed',
  };
}

function deploymentTransition(
  ctx: PlanContext,
  args: {
    command: DeploymentTransition['command'];
    from: Deployment;
    toPrimaryVersionId: VersionId;
    patchId: PatchId | null;
    evalRunId: EvalRun['id'] | null;
    idempotencyKey: IdempotencyKey;
    at: Iso8601;
  }
): DeploymentTransition {
  return {
    id: transitionId(ctx.nextId('trn')),
    workspaceId: ctx.context.workspaceId,
    botId: ctx.context.botId,
    command: args.command,
    fromPrimaryVersionId: args.from.primaryVersionId,
    toPrimaryVersionId: args.toPrimaryVersionId,
    fromGeneration: args.from.generation,
    toGeneration: args.from.generation + 1,
    patchId: args.patchId,
    evalRunId: args.evalRunId,
    idempotencyKey: args.idempotencyKey,
    actor: ctx.context.actor.id,
    createdAt: args.at,
  };
}

function planPosture(
  t: Tables,
  input: DeploymentCommandInput,
  ctx: PlanContext,
  command: 'preview' | 'stage',
  posture: (candidate: BrainVersion) => Deployment['posture']
): Planned<Deployment> {
  const denied = forbidden<Deployment>(
    ctx,
    command === 'preview' ? 'previewCandidate' : 'stageCandidate'
  );
  if (denied) return denied;
  // The posture builder is a closure and cannot be hashed; canaryBps is the only extra
  // payload a staging command carries, so it is hashed explicitly.
  const request = {
    candidateVersionId: input.candidateVersionId,
    expectedGeneration: input.expectedGeneration,
    command,
    canaryBps: (input as DeploymentCommandInput & { canaryBps?: Bps }).canaryBps ?? null,
  };
  const COMMAND = command === 'preview' ? 'previewCandidate' : 'stageCandidate';
  const replay = lookupReplay(t.idempotency, COMMAND, input.idempotencyKey, request);
  if (replay.kind === 'conflict') return fail('conflict', replay.message);
  if (replay.kind === 'replayed') return replayed<Deployment>(replay.outcome);
  const { requestHash } = replay;
  const no = (code: OpErrorCode, message: string, detail?: unknown) =>
    reject<Deployment>(ctx, COMMAND, input.idempotencyKey, requestHash, code, message, detail);

  const deployment = t.deployments[0];
  if (!deployment) return no('not_found', 'deployment missing');
  if (deployment.generation !== input.expectedGeneration) {
    return no(
      'conflict',
      `deployment is at generation ${deployment.generation}, expected ${input.expectedGeneration}`
    );
  }
  const cand = candidateChecks(t, input.candidateVersionId, ctx);
  if (cand.code || !cand.version) {
    return no(cand.code ?? 'not_found', 'candidate version is not usable', {
      ok: false,
      checks: cand.checks,
    } satisfies PreflightReport);
  }

  const at = ctx.now();
  const next: Deployment = {
    ...deployment,
    posture: posture(cand.version),
    generation: deployment.generation + 1,
    updatedAt: at,
    updatedBy: ctx.context.actor.id,
  };
  const transition = deploymentTransition(ctx, {
    command,
    from: deployment,
    toPrimaryVersionId: deployment.primaryVersionId,
    patchId: null,
    evalRunId: null,
    idempotencyKey: input.idempotencyKey,
    at,
  });
  return commit(ctx, COMMAND, input.idempotencyKey, requestHash, next, [
    w('deployments', next),
    w('transitions', transition),
    w(
      'audit',
      auditEvent(ctx, {
        action: `deployment.${command}`,
        objectType: 'Deployment',
        objectId: DEPLOYMENT_KEY,
        before: deployment,
        after: next,
        meta: { transitionId: transition.id, candidateVersionId: input.candidateVersionId },
      })
    ),
  ]);
}

export function planPreviewCandidate(
  t: Tables,
  input: DeploymentCommandInput,
  ctx: PlanContext
): Planned<Deployment> {
  return planPosture(t, input, ctx, 'preview', (candidate) => ({
    state: 'previewing',
    candidateVersionId: candidate.id,
  }));
}

export function planStageCandidate(
  t: Tables,
  input: DeploymentCommandInput & { canaryBps: Bps },
  ctx: PlanContext
): Planned<Deployment> {
  return planPosture(t, input, ctx, 'stage', (candidate) => ({
    state: 'staged',
    candidateVersionId: candidate.id,
    canaryBps: input.canaryBps,
  }));
}

// ── promotion preflight ──────────────────────────────────────────────────────

export interface PromoteInput extends DeploymentCommandInput {
  patchId: PatchId;
  evalRunId: EvalRun['id'];
}

export interface PromoteResult {
  deployment: Deployment;
  preflight: PreflightReport;
  /**
   * Written in the SAME transaction as the swap. Promotion used to be three calls — promote,
   * then `updatePatch`, then `setClusterStatus` — whose results the caller dropped on the
   * floor, so a conflict on either follow-up left the deployed version, the patch and the
   * cluster disagreeing while the action reported success. They are one command now, and
   * these are the rows it produced so a surface can render them without re-reading.
   */
  patch: Patch;
  /** null when the patch's cluster is not in this store (a patch may outlive its analysis). */
  cluster: GapCluster | null;
}

/**
 * The whole safety argument for promotion lives here, and it is deliberately a pure
 * function of a transactional read snapshot: preflight and the generation CAS happen
 * together, so a fact cannot be revoked between the check and the swap.
 *
 * Returns the first failing check's error code so the caller gets the SPECIFIC reason
 * ('blocked_by_regression', 'missing_required_facts', 'conflict') rather than a generic one.
 */
export function runPromotionPreflight(args: {
  deployment: Deployment;
  expectedGeneration: number;
  patch: Patch | null;
  candidateVersionId: VersionId;
  versions: readonly BrainVersion[];
  evalRunId: EvalRun['id'];
  evalRuns: readonly EvalRun[];
  approvals: readonly PatchApproval[];
  facts: readonly PolicyFact[];
  overlay: RevocationOverlay;
  /**
   * The workspace's suites, so `eval_run_used_current_suite` can be decided. OPTIONAL only
   * because the advisory mirror in core/patches/preflight.ts has not been given them yet —
   * omitting them FAILS the check rather than skipping it, because "we could not tell
   * whether the gate was current" is not a reason to promote.
   */
  suites?: readonly EvalSuite[];
  ctx: PlanContext;
}): { report: PreflightReport; code: OpErrorCode | null } {
  const checks: PreflightCheck[] = [];
  const codes: (OpErrorCode | null)[] = [];
  const push = (c: PreflightCheck, code: OpErrorCode) => {
    checks.push(c);
    codes.push(c.passed ? null : code);
  };
  const skip = (name: string, code: OpErrorCode) =>
    push(check(name, false, NOT_EVALUATED), code);

  // 1. generation CAS
  const genOk = args.deployment.generation === args.expectedGeneration;
  push(
    check(
      'generation_matches',
      genOk,
      `deployment generation ${args.deployment.generation}, expected ${args.expectedGeneration}`
    ),
    'conflict'
  );

  // 2. patch exists
  const patch = args.patch;
  push(
    check('patch_exists', patch !== null, patch ? `patch ${patch.id} found` : 'patch not found'),
    'not_found'
  );

  // 3. the deployment's primary is the patch's base — otherwise the patch was built
  //    against a world that no longer exists.
  if (patch) {
    const baseOk = args.deployment.primaryVersionId === patch.baseVersionId;
    push(
      check(
        'primary_is_patch_base',
        baseOk,
        `primary ${args.deployment.primaryVersionId}, patch base ${patch.baseVersionId}`
      ),
      'precondition_failed'
    );
  } else {
    skip('primary_is_patch_base', 'precondition_failed');
  }

  // 4/5. candidate exists and belongs to this workspace + bot
  const cand = candidateChecks({ versions: args.versions }, args.candidateVersionId, args.ctx);
  for (const c of cand.checks) push(c, c.name === 'candidate_exists' ? 'not_found' : 'precondition_failed');
  if (cand.checks.length === 1) skip('candidate_belongs_to_bot', 'precondition_failed');
  const candidate = cand.version;

  // 6. candidate descends from the patch base
  if (candidate && patch) {
    const parentOk = candidate.parentVersionId === patch.baseVersionId;
    push(
      check(
        'candidate_parent_is_base',
        parentOk,
        `candidate parent ${candidate.parentVersionId}, patch base ${patch.baseVersionId}`
      ),
      'precondition_failed'
    );
  } else {
    skip('candidate_parent_is_base', 'precondition_failed');
  }

  // 7. the manifest still hashes to the recorded value
  if (candidate) {
    const recomputed = canonicalHash(candidate.manifest);
    const hashOk = recomputed === candidate.manifestHash;
    push(
      check(
        'candidate_manifest_hash_matches',
        hashOk,
        hashOk ? candidate.manifestHash : `stored ${candidate.manifestHash}, recomputed ${recomputed}`
      ),
      'precondition_failed'
    );
  } else {
    skip('candidate_manifest_hash_matches', 'precondition_failed');
  }

  // 8. compiled from the patch's CURRENT revision — a later edit bumps the revision and
  //    must therefore invalidate this candidate.
  if (candidate && patch) {
    const cf = candidate.compiledFromPatch;
    const ok = cf !== null && cf.patchId === patch.id && cf.patchRevision === patch.revision;
    push(
      check(
        'candidate_compiled_from_current_patch_revision',
        ok,
        cf === null
          ? 'candidate was not compiled from a patch'
          : `compiled from patch ${cf.patchId} revision ${cf.patchRevision}, patch is at revision ${patch.revision}`
      ),
      'precondition_failed'
    );
  } else {
    skip('candidate_compiled_from_current_patch_revision', 'precondition_failed');
  }

  // 9/10. the named eval run exists and actually evaluated THIS candidate
  const evalRun = args.evalRuns.find((r) => r.id === args.evalRunId) ?? null;
  push(
    check(
      'eval_run_exists',
      evalRun !== null,
      evalRun ? `eval run ${evalRun.id} found` : `eval run ${args.evalRunId} not found`
    ),
    'not_found'
  );
  if (evalRun && candidate) {
    const ok =
      evalRun.candidate !== null &&
      evalRun.candidate.versionId === candidate.id &&
      evalRun.candidate.manifestHash === candidate.manifestHash;
    push(
      check(
        'eval_run_matches_candidate',
        ok,
        evalRun.candidate === null
          ? 'eval run has no candidate variant'
          : `eval run candidate ${evalRun.candidate.versionId}, promoting ${candidate.id}`
      ),
      'precondition_failed'
    );
  } else {
    skip('eval_run_matches_candidate', 'precondition_failed');
  }

  // 11. an approval that signs revision AND content AND candidate AND the eval run.
  if (patch && candidate && evalRun) {
    const signing = args.approvals.filter(
      (a) =>
        a.patchId === patch.id &&
        a.decision === 'approved' &&
        a.patchRevision === patch.revision &&
        a.behaviorHash === patch.behaviorHash &&
        a.candidateVersionId === candidate.id &&
        a.candidateManifestHash === candidate.manifestHash &&
        a.evalRunId === evalRun.id &&
        a.evalSummaryHash === evalRun.summaryHash
    );
    push(
      check(
        'approval_signs_current_state',
        signing.length > 0,
        signing.length > 0
          ? `approval ${signing[0].id} signs patch revision ${patch.revision}`
          : `no 'approved' decision signs patch revision ${patch.revision}, behaviorHash ${patch.behaviorHash}, candidate ${candidate.id} and eval run ${evalRun.id}`
      ),
      'precondition_failed'
    );
  } else {
    skip('approval_signs_current_state', 'precondition_failed');
  }

  // 12. regressions are a hard block — not a warning, not overridable.
  if (evalRun) {
    const regressed = evalRun.summary.regressedScenarioIds;
    push(
      check(
        'no_regressed_scenarios',
        regressed.length === 0,
        regressed.length === 0 ? 'no regressions' : `regressed: ${regressed.join(', ')}`
      ),
      'blocked_by_regression'
    );
  } else {
    skip('no_regressed_scenarios', 'blocked_by_regression');
  }

  // 13. every embedded FactSnapshot is still resolvable and not revoked. Running this
  //     INSIDE the transaction is precisely what stops a revocation racing the promotion.
  if (candidate) {
    const revoked = new Set<string>(args.overlay.revokedFactIds);
    const problems: string[] = [];
    for (const snap of candidate.manifest.facts) {
      const row = findFactRow(args.facts, snap.key, snap.revision);
      if (!row) {
        problems.push(`${snap.key}@${snap.revision}: no such revision`);
        continue;
      }
      if (row.status === 'draft' || row.status === 'revoked') {
        problems.push(`${snap.key}@${snap.revision}: status ${row.status}`);
        continue;
      }
      // FULL projection equality, not just the hash. Comparing hashes alone lets a manifest
      // embed a value the ledger never authorised, as long as the two agree with each other.
      const expected = projectFactSnapshot(row);
      if (!expected || canonicalHash(expected) !== canonicalHash(snap)) {
        problems.push(
          `${snap.key}@${snap.revision}: embedded snapshot does not match the stored fact`
        );
        continue;
      }
      if (revoked.has(row.id) || revoked.has(snap.factId)) {
        problems.push(`${snap.key}@${snap.revision}: revoked by overlay generation ${args.overlay.generation}`);
      }
    }
    push(
      check(
        'required_facts_available',
        problems.length === 0,
        problems.length === 0
          ? `${candidate.manifest.facts.length} embedded fact snapshot(s) match the fact ledger`
          : problems.join('; ')
      ),
      'missing_required_facts'
    );
  } else {
    skip('required_facts_available', 'missing_required_facts');
  }

  // Price and stock are commerce CLAIMS shown to a shopper, so their pinned hashes get the
  // same treatment as facts. There is no product ledger to compare against — products live
  // only inside manifests — so the check is that each snapshot describes itself.
  if (candidate) {
    const broken = candidate.manifest.products
      .filter((p) => productContentHash(p) !== p.contentHash)
      .map((p) => `${p.sku}@${p.revision}`);
    push(
      check(
        'embedded_products_intact',
        broken.length === 0,
        broken.length === 0
          ? `${candidate.manifest.products.length} embedded product snapshot(s) hash to their contentHash`
          : `contentHash does not describe the snapshot: ${broken.join(', ')}`
      ),
      'precondition_failed'
    );
  } else {
    skip('embedded_products_intact', 'precondition_failed');
  }

  // 15. the evidence was produced by the CURRENT gate. A suite version is superseded when a
  //     scenario is added or tightened — usually because something got through — so a run
  //     against the old one is a pass on a test the team has already replaced. It says
  //     nothing about the standard being applied today, and promotion may not rest on it.
  if (evalRun) {
    const suites = args.suites;
    if (!suites) {
      push(
        check(
          'eval_run_used_current_suite',
          false,
          'the suite table was not supplied, so it cannot be shown that the eval run used the current suite version'
        ),
        'precondition_failed'
      );
    } else {
      const suite = suites.find((s) => s.currentVersionId === evalRun.suiteVersionId) ?? null;
      const current = suites.map((s) => `${s.id}→${s.currentVersionId}`).join(', ');
      push(
        check(
          'eval_run_used_current_suite',
          suite !== null,
          suite !== null
            ? `eval run used suite version ${evalRun.suiteVersionId}, which is current for suite ${suite.id}`
            : `eval run used suite version ${evalRun.suiteVersionId}, which is not the current version of any suite (current: ${current || 'no suite published'})`
        ),
        'precondition_failed'
      );
    }
  } else {
    skip('eval_run_used_current_suite', 'precondition_failed');
  }

  const firstFailure = codes.find((c) => c !== null) ?? null;
  return { report: { ok: firstFailure === null, checks }, code: firstFailure };
}

export function planPromoteCandidate(
  t: Tables,
  input: PromoteInput,
  ctx: PlanContext
): Planned<PromoteResult> {
  const denied = forbidden<PromoteResult>(ctx, 'promoteCandidate');
  if (denied) return denied;

  const request = {
    candidateVersionId: input.candidateVersionId,
    expectedGeneration: input.expectedGeneration,
    patchId: input.patchId,
    evalRunId: input.evalRunId,
  };
  const COMMAND = 'promoteCandidate';
  const replay = lookupReplay(t.idempotency, COMMAND, input.idempotencyKey, request);
  if (replay.kind === 'conflict') return fail('conflict', replay.message);
  if (replay.kind === 'replayed') return replayed<PromoteResult>(replay.outcome);
  const { requestHash } = replay;
  const no = (code: OpErrorCode, message: string, detail?: unknown) =>
    reject<PromoteResult>(ctx, COMMAND, input.idempotencyKey, requestHash, code, message, detail);

  const deployment = t.deployments[0];
  const overlay = t.overlays[0];
  if (!deployment) return no('not_found', 'deployment missing');
  if (!overlay) return no('not_found', 'revocation overlay missing');

  const patch = t.patches.find((p) => p.id === input.patchId) ?? null;
  const { report, code } = runPromotionPreflight({
    deployment,
    expectedGeneration: input.expectedGeneration,
    patch,
    candidateVersionId: input.candidateVersionId,
    versions: t.versions,
    evalRunId: input.evalRunId,
    evalRuns: t.evalRuns,
    approvals: t.approvals,
    facts: t.facts,
    overlay,
    suites: t.suites,
    ctx,
  });

  // A failed preflight changes NOTHING — no deployment write, no transition, no audit, and
  // no patch or cluster status either: all four rows move together or none of them do.
  if (!report.ok || code !== null) {
    return no(code ?? 'precondition_failed', 'promotion preflight failed', report);
  }
  // Unreachable: `patch_exists` is a preflight check. Stated so the compiler can see it too.
  if (!patch) return no('not_found', `patch ${input.patchId} not found`);

  const at = ctx.now();
  const next: Deployment = {
    ...deployment,
    primaryVersionId: input.candidateVersionId,
    posture: { state: 'stable' },
    generation: deployment.generation + 1,
    updatedAt: at,
    updatedBy: ctx.context.actor.id,
  };
  const transition = deploymentTransition(ctx, {
    command: 'promote',
    from: deployment,
    toPrimaryVersionId: input.candidateVersionId,
    patchId: input.patchId,
    evalRunId: input.evalRunId,
    idempotencyKey: input.idempotencyKey,
    at,
  });

  /*
   * ★ THE PATCH AND ITS CLUSTER MOVE HERE, IN THIS WRITE SET.
   *
   * NOTE THE ABSENT REVISION BUMP. `planUpdatePatch` bumps `Patch.revision` on every edit,
   * and that is exactly right for an edit — it invalidates approvals and eval runs, which
   * both sign a specific revision. But this is not an edit: it is the RECORD of the
   * promotion those very signatures authorised. Bumping the revision here would invalidate
   * the approval that just permitted the swap, leaving the patch un-promotable a moment
   * after it was promoted (see the long note in src/lib/workspace/provider.tsx). So the
   * status transition is written directly, with `behaviorHash` and `revision` carried over
   * verbatim: nothing behaviour-affecting changes, so nothing signed becomes stale.
   */
  const promotedPatch: Patch = {
    ...patch,
    status: 'promoted',
    // The run that authorised the swap, recorded on the row the contract reserves for it.
    approvedEvalRunId: input.evalRunId,
  };
  const cluster = t.clusters.find((c) => c.id === patch.clusterId) ?? null;
  const patchedCluster: GapCluster | null =
    cluster && cluster.status !== 'patched' ? { ...cluster, status: 'patched' } : cluster;

  const value: PromoteResult = {
    deployment: next,
    preflight: report,
    patch: promotedPatch,
    cluster: patchedCluster,
  };
  const writes: Write[] = [
    w('deployments', next),
    w('transitions', transition),
    w('patches', promotedPatch),
  ];
  if (patchedCluster) writes.push(w('clusters', patchedCluster));
  writes.push(
    w(
      'audit',
      auditEvent(ctx, {
        action: 'deployment.promote',
        objectType: 'Deployment',
        objectId: DEPLOYMENT_KEY,
        before: deployment,
        after: next,
        meta: {
          transitionId: transition.id,
          patchId: input.patchId,
          evalRunId: input.evalRunId,
          candidateVersionId: input.candidateVersionId,
          // One command, one audit event — so it records everything the command moved.
          patchStatus: promotedPatch.status,
          clusterId: patchedCluster?.id ?? null,
          clusterStatus: patchedCluster?.status ?? null,
        },
      })
    )
  );
  return commit(ctx, COMMAND, input.idempotencyKey, requestHash, value, [
    ...writes,
    w('usage', {
      id: ctx.nextId('use'),
      workspaceId: ctx.context.workspaceId,
      eventType: 'patch_promoted' as const,
      quantity: 1,
      sourceType: 'Patch',
      sourceId: input.patchId,
      occurredAt: at,
    }),
  ]);
}

/**
 * A rollback is a NEW FORWARD transition, never an edit or a deletion: no existing version
 * or transition is mutated, relabelled or removed, so the deployment history stays a
 * truthful append-only log of what was live and when.
 */
export function planRollbackTo(
  t: Tables,
  input: {
    targetVersionId: VersionId;
    expectedGeneration: number;
    idempotencyKey: IdempotencyKey;
  },
  ctx: PlanContext
): Planned<Deployment> {
  const denied = forbidden<Deployment>(ctx, 'rollbackTo');
  if (denied) return denied;
  const request = {
    targetVersionId: input.targetVersionId,
    expectedGeneration: input.expectedGeneration,
  };
  const COMMAND = 'rollbackTo';
  const replay = lookupReplay(t.idempotency, COMMAND, input.idempotencyKey, request);
  if (replay.kind === 'conflict') return fail('conflict', replay.message);
  if (replay.kind === 'replayed') return replayed<Deployment>(replay.outcome);
  const { requestHash } = replay;
  const no = (code: OpErrorCode, message: string, detail?: unknown) =>
    reject<Deployment>(ctx, COMMAND, input.idempotencyKey, requestHash, code, message, detail);

  const deployment = t.deployments[0];
  if (!deployment) return no('not_found', 'deployment missing');
  if (deployment.generation !== input.expectedGeneration) {
    return no(
      'conflict',
      `deployment is at generation ${deployment.generation}, expected ${input.expectedGeneration}`
    );
  }
  const cand = candidateChecks(t, input.targetVersionId, ctx);
  if (cand.code || !cand.version) {
    return no(cand.code ?? 'not_found', 'rollback target is not usable', {
      ok: false,
      checks: cand.checks,
    } satisfies PreflightReport);
  }

  const at = ctx.now();
  const next: Deployment = {
    ...deployment,
    primaryVersionId: input.targetVersionId,
    posture: { state: 'stable' },
    generation: deployment.generation + 1,
    updatedAt: at,
    updatedBy: ctx.context.actor.id,
  };
  const transition = deploymentTransition(ctx, {
    command: 'rollback',
    from: deployment,
    toPrimaryVersionId: input.targetVersionId,
    patchId: null,
    evalRunId: null,
    idempotencyKey: input.idempotencyKey,
    at,
  });
  return commit(ctx, COMMAND, input.idempotencyKey, requestHash, next, [
    w('deployments', next),
    w('transitions', transition),
    w(
      'audit',
      auditEvent(ctx, {
        action: 'deployment.rollback',
        objectType: 'Deployment',
        objectId: DEPLOYMENT_KEY,
        before: deployment,
        after: next,
        meta: { transitionId: transition.id, targetVersionId: input.targetVersionId },
      })
    ),
  ]);
}

// ═══════════════════════════ bootstrap ═══════════════════════════

/**
 * The minimum a store needs to exist: a tenant, a bot, and a primary version to point at.
 * Everything else arrives through commands, so both adapters start from the same state.
 */
export interface StoreSeed {
  workspace: Workspace;
  bot: Bot;
  primaryVersion: BrainVersion;
}

export interface StoreOptions {
  context: StoreContext;
  seed: StoreSeed;
  /** Injected so ids and timestamps are deterministic in tests and seeds. */
  clock?: () => number;
  ids?: IdFactory;
}

/** The rows written at bootstrap. Deliberately writes NO audit event: seeding is not a mutation. */
export function seedWrites(seed: StoreSeed, actor: Actor): Write[] {
  const overlay: RevocationOverlay = {
    generation: 0,
    revokedFactIds: [],
    updatedAt: seed.workspace.createdAt,
  };
  const deployment: Deployment = {
    workspaceId: seed.workspace.id,
    botId: seed.bot.id,
    environment: 'production',
    primaryVersionId: seed.primaryVersion.id,
    posture: { state: 'stable' },
    generation: 0,
    updatedAt: seed.workspace.createdAt,
    updatedBy: actor.id,
  };
  return [
    w('workspaces', seed.workspace),
    w('bots', seed.bot),
    w('versions', seed.primaryVersion),
    w('overlays', overlay),
    w('deployments', deployment),
  ];
}

// ═══════════════════════════ the store interface ═══════════════════════════

/**
 * What both adapters actually implement: the frozen `DemoWorkspaceStore` port, with two
 * ADDITIVE widenings —
 *
 *  • `recordChatTurn` takes `frame`, `snapshot` and `stateAfter` as OPTIONAL, because the
 *    store recomputes the decision anyway;
 *  • `promoteCandidate` returns the promoted patch and its cluster alongside the deployment,
 *    because it now writes all three in one transaction and a caller should not have to
 *    re-read rows the command already produced.
 *
 * Every caller written against the frozen port still compiles and still works. The assertion
 * below keeps that promise honest: if this interface ever stops satisfying the frozen port,
 * the build breaks here rather than at a call site.
 */
export interface ShopPatchStore
  extends Omit<DemoWorkspaceStore, 'recordChatTurn' | 'promoteCandidate'> {
  recordChatTurn(input: RecordChatTurnInput): Promise<OpResult<RecordChatTurnResult>>;
  promoteCandidate(
    cmd: DeploymentCommandInput & { patchId: PatchId; evalRunId: EvalRun['id'] }
  ): Promise<OpResult<PromoteResult>>;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
type AssertImplementsFrozenPort = ShopPatchStore extends DemoWorkspaceStore ? true : never;
const _portCompatible: AssertImplementsFrozenPort = true;
void _portCompatible;

export function assertSeedMatchesContext(options: StoreOptions): void {
  const { seed, context } = options;
  if (seed.workspace.id !== context.workspaceId) {
    throw new Error('store seed workspace does not match store context workspaceId');
  }
  if (seed.bot.id !== context.botId) {
    throw new Error('store seed bot does not match store context botId');
  }
  if (seed.bot.workspaceId !== context.workspaceId) {
    throw new Error('store seed bot belongs to a different workspace');
  }
}
