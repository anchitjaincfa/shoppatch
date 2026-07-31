/**
 * ShopPatch — frozen domain contracts (v2, post Codex round 4).
 *
 * SERIAL GATE. No feature workstream may edit this file.
 *
 * ── The four structural corrections that make the safety claims TRUE ──────────
 *
 * 1. TRUSTED RENDERER. There is no merchant-controlled renderable string anywhere.
 *    Shopper-visible text is assembled ONLY from (a) code-owned reviewed copy blocks
 *    and (b) values resolved from authorized facts/products. A merchant contributes
 *    FACTS, never prose. Therefore "an unauthorized policy claim" is not a thing the
 *    execution model has an operation to produce — rather than something a validator
 *    tries to notice afterwards.
 *
 * 2. IMMUTABLE SNAPSHOTS. A BrainVersion embeds fully-resolved fact and product
 *    snapshots, so the runtime is a pure function of (snapshot, state, message) and an
 *    eval run is exactly reproducible. Live revocation is a separate, explicitly-pinned
 *    safety overlay.
 *
 * 3. VERSIONED SUITES. Eval suites are immutable versions containing scenario
 *    snapshots, so "the frozen suite" is actually frozen.
 *
 * 4. TRANSACTIONAL COMMANDS. Promotion is one store command that performs preflight and
 *    the generation compare-and-swap together, so a fact cannot be revoked between the
 *    check and the swap. Deployment history is an immutable transition log.
 *
 * ── Evidence direction (never reversed) ──────────────────────────────────────
 *    Shopper conversations → evidence of DEMAND (GapEvent, PatchEvidence).
 *    Merchants → the ANSWER (PolicyFact with authoritative provenance).
 *    There is deliberately no type-level path from Message.text to FactValue.
 */

// ═══════════════════════════ branded identifiers ═══════════════════════════
// Branding the high-risk ids: passing a ConversationId where a WorkspaceId belongs is
// otherwise a routine, silent bug.

declare const brand: unique symbol;
type Brand<T, B> = T & { readonly [brand]: B };

export type WorkspaceId = Brand<string, 'WorkspaceId'>;
export type BotId = Brand<string, 'BotId'>;
export type FactId = Brand<string, 'FactId'>;
export type ArticleId = Brand<string, 'ArticleId'>;
export type TemplateId = Brand<string, 'TemplateId'>;
export type CopyId = Brand<string, 'CopyId'>;
export type ProductId = Brand<string, 'ProductId'>;
export type PlaybookId = Brand<string, 'PlaybookId'>;
export type VersionId = Brand<string, 'VersionId'>;
export type ConversationId = Brand<string, 'ConversationId'>;
export type MessageId = Brand<string, 'MessageId'>;
export type BotRunId = Brand<string, 'BotRunId'>;
export type GapId = Brand<string, 'GapId'>;
export type ClusterId = Brand<string, 'ClusterId'>;
export type AnalysisRunId = Brand<string, 'AnalysisRunId'>;
export type PatchId = Brand<string, 'PatchId'>;
export type SuiteId = Brand<string, 'SuiteId'>;
export type SuiteVersionId = Brand<string, 'SuiteVersionId'>;
export type ScenarioId = Brand<string, 'ScenarioId'>;
export type EvalRunId = Brand<string, 'EvalRunId'>;
export type TransitionId = Brand<string, 'TransitionId'>;
export type PolicyTaskId = Brand<string, 'PolicyTaskId'>;
export type SourceId = Brand<string, 'SourceId'>;
export type SegmentId = Brand<string, 'SegmentId'>;

/** Stable dotted key: 'shipping.international', 'returns.window', 'discount.authority'. */
export type FactKey = Brand<string, 'FactKey'>;
export type SlotName = Brand<string, 'SlotName'>;
/** Named slot inside an ArticleTemplate that a fact binds into. */
export type TemplateSlot = Brand<string, 'TemplateSlot'>;
/**
 * Content-addressing checksum over canonical JSON (see core/hash.ts). Scope is named per
 * field — `manifestHash`, `behaviorHash`, `valueHash`, `summaryHash` each hash a different
 * projection, and each call site says which.
 *
 * NOT a cryptographic hash and never used as one: it authenticates nothing, signs nothing,
 * and guards no secret. It exists to detect drift — "is this the same content I compiled
 * against?" — in a single-tenant corpus. Integrity against a motivated attacker comes from
 * the store comparing embedded snapshots against the authoritative ledger row, not from
 * hash strength.
 */
export type ContentHash = Brand<string, 'ContentHash'>;
export type ActorId = Brand<string, 'ActorId'>;
export type IdempotencyKey = Brand<string, 'IdempotencyKey'>;

export type Iso8601 = Brand<string, 'Iso8601'>;

/** Basis points, 0..10000. Validated at construction. */
export type Bps = Brand<number, 'Bps'>;

// ═══════════════════════════ versioning of the engine itself ═══════════════════════════

/**
 * A change to intent detection, slot extraction, rendering or guardrail evaluation can
 * change outputs with an unchanged brain hash. Every executed run records these.
 */
export interface EngineVersions {
  retriever: string;
  renderer: string;
  slotExtractor: string;
  guardrails: string;
  assertions: string;
}

// ═══════════════════════════ tenancy & identity ═══════════════════════════

export type Role =
  | 'agency_owner'
  | 'agency_admin'
  | 'analyst'
  | 'client_admin'
  | 'client_viewer';

export type Capability =
  | 'workspace.read'
  | 'chat.send'
  | 'patch.draft'
  | 'fact.attest'
  | 'patch.approve'
  | 'eval.run'
  | 'deployment.preview'
  | 'deployment.stage'
  | 'deployment.promote'
  | 'deployment.rollback'
  | 'settings.manage';

export interface Actor {
  id: ActorId;
  displayName: string;
  role: Role;
}

export interface Workspace {
  id: WorkspaceId;
  agencyId: string;
  name: string;
  slug: string;
  /** Honest labelling of corpus origin, surfaced in the UI. */
  dataOrigin: 'scenario_seed' | 'imported' | 'live';
  createdAt: Iso8601;
}

export interface Bot {
  id: BotId;
  workspaceId: WorkspaceId;
  name: string;
  runtimeType: 'shoppatch_deterministic';
  createdAt: Iso8601;
}

/** Adapter instances are bound to exactly one (workspace, bot). Made explicit, not implied. */
export interface StoreContext {
  workspaceId: WorkspaceId;
  botId: BotId;
  actor: Actor;
}

// ═══════════════════════════ provenance ═══════════════════════════

/**
 * Discriminated so that invalid combinations are unrepresentable. `unknown` is a
 * first-class, shippable outcome: it opens a PolicyTask and the bot keeps abstaining.
 * The product never pressures anyone into inventing an answer to finish a flow.
 */
export type Provenance =
  | { kind: 'commerce_record'; sourceId: SourceId; recordRef: string }
  | { kind: 'approved_document'; sourceId: SourceId; documentRef: string }
  | { kind: 'merchant_attestation'; attestedBy: ActorId; attestedAt: Iso8601; note: string }
  | { kind: 'unknown' };

/** Provenance that can support an APPROVED fact. `unknown` is excluded by construction. */
export type AuthoritativeProvenance = Exclude<Provenance, { kind: 'unknown' }>;

export interface ProvenanceSource {
  id: SourceId;
  workspaceId: WorkspaceId;
  kind: 'commerce_record' | 'approved_document';
  label: string;
  /** Uploaded/pasted content only. v1 never fetches arbitrary URLs (SSRF + hostile docs). */
  detail: string;
  addedBy: ActorId;
  addedAt: Iso8601;
}

// ═══════════════════════════ facts ═══════════════════════════

export type FactValue =
  | { type: 'countries'; included: string[]; excluded: string[] }
  | { type: 'window'; days: number }
  | { type: 'fee'; amountCents: number; currency: string; freeAboveCents?: number }
  | { type: 'duration'; minDays: number; maxDays: number }
  | { type: 'boolean'; value: boolean }
  /** Controlled short prose. Only ever written by a merchant command; never from conversation text. */
  | { type: 'text'; value: string };

/**
 * Fact revisions are INSERT-ONLY. (key, revision) is immutable once written — otherwise a
 * pinned FactRef could silently change deployed behaviour without changing any hash.
 * An approved fact structurally cannot carry `unknown` provenance.
 */
export type PolicyFact =
  | {
      status: 'approved' | 'superseded';
      id: FactId;
      workspaceId: WorkspaceId;
      key: FactKey;
      revision: number;
      value: FactValue;
      provenance: AuthoritativeProvenance;
      valueHash: ContentHash;
      effectiveFrom: Iso8601;
      effectiveTo: Iso8601 | null;
      createdAt: Iso8601;
      createdBy: ActorId;
    }
  | {
      status: 'draft' | 'revoked';
      id: FactId;
      workspaceId: WorkspaceId;
      key: FactKey;
      revision: number;
      value: FactValue;
      provenance: Provenance;
      valueHash: ContentHash;
      effectiveFrom: Iso8601;
      effectiveTo: Iso8601 | null;
      createdAt: Iso8601;
      createdBy: ActorId;
    };

/**
 * Resolution rule (frozen — both adapters must satisfy the shared conformance test):
 * among facts with the same key and status 'approved', select those whose
 * [effectiveFrom, effectiveTo) contains `at` (effectiveFrom inclusive, effectiveTo
 * exclusive; null effectiveTo = open-ended). If several match, the HIGHEST revision wins.
 * 'superseded' is usable for historical resolution only. 'draft'/'revoked' are never resolvable.
 */
export interface FactRef {
  key: FactKey;
  revision: number;
  /** Detects same-revision mutation. Compile fails if the stored fact no longer matches. */
  valueHash: ContentHash;
}

/**
 * Fully resolved and embedded in an immutable BrainVersion. The runtime reads only this.
 *
 * HASH SCOPE (normative): `valueHash === canonicalHash(value)`. Exactly the value, nothing
 * else — not the id, revision or provenance, so the same authorized value hashes identically
 * wherever it appears. Every producer and every verifier must use this scope; a hedge that
 * accepts several candidate scopes makes the weakest one load-bearing.
 */
export interface FactSnapshot {
  factId: FactId;
  key: FactKey;
  revision: number;
  value: FactValue;
  valueHash: ContentHash;
  provenance: AuthoritativeProvenance;
}

/** The first-class UNKNOWN workflow promised by the provenance rule. */
export interface PolicyTask {
  id: PolicyTaskId;
  workspaceId: WorkspaceId;
  factKey: FactKey;
  /** Why we need it — always demand evidence, never a proposed answer. */
  raisedByClusterId: ClusterId | null;
  raisedByPatchId: PatchId | null;
  status: 'open' | 'answered' | 'dismissed';
  assignedTo: ActorId | null;
  createdAt: Iso8601;
  resolvedFactId: FactId | null;
}

// ═══════════════════════════ catalog ═══════════════════════════

/**
 * Price and stock are mutable commerce claims, so they are revisioned and pinned.
 *
 * HASH SCOPE (normative): `contentHash === canonicalHash({id, sku, title, keywords,
 * attributes, priceCents, currency, stockQty, revision})` — every field except the hash
 * itself. Verify it before matching or rendering: without that check a price, stock
 * quantity, title or SKU can change under an unchanged revision and still reach a shopper,
 * which is precisely the drift the fact path already refuses.
 */
export interface ProductSnapshot {
  id: ProductId;
  sku: string;
  title: string;
  keywords: string[];
  /** e.g. { size: '10', surface: 'trail', support: 'neutral' } */
  attributes: Record<string, string>;
  priceCents: number;
  currency: string;
  stockQty: number;
  revision: number;
  contentHash: ContentHash;
}

// ═══════════════════════════ the trusted renderer ═══════════════════════════

/**
 * The heart of the safety model. A RenderNode is either code-owned reviewed copy, or a
 * value pulled from an authorized fact/product. There is no `string` a merchant can type
 * that reaches a shopper.
 */
export type RenderNode =
  | { kind: 'copy'; copyId: CopyId }
  | { kind: 'fact'; slot: TemplateSlot }
  | { kind: 'product'; slot: TemplateSlot; field: 'title' | 'price' | 'stock' | 'sku' };

/**
 * Code-owned, reviewed. Ships in the seed; a merchant selects one, they cannot author one.
 * This is a deliberate v1 limitation, stated in the capability matrix: ShopPatch composes
 * answers from reviewed copy blocks plus YOUR authorized facts.
 */
export interface ArticleTemplate {
  id: TemplateId;
  name: string;
  topic: string;
  nodes: RenderNode[];
  /** Slots the binder must fill, with the FactValue type each accepts. */
  factSlots: { slot: TemplateSlot; accepts: FactValue['type'][] }[];
  productSlots: TemplateSlot[];
}

/** Approved copy registry entry. Literal shopper-visible text lives only here. */
export interface ApprovedCopy {
  id: CopyId;
  text: string;
}

/**
 * An article is a BINDING, not prose: template + which fact fills which slot.
 * Required fact keys are DERIVED from bindings (never separately declared, so they cannot drift).
 */
export interface KbArticle {
  id: ArticleId;
  workspaceId: WorkspaceId;
  /** Retrieval + admin display only. Never rendered to a shopper. */
  title: string;
  topic: string;
  keywords: string[];
  templateId: TemplateId;
  factBindings: Record<TemplateSlot, FactKey>;
  createdAt: Iso8601;
}

/** Output of the trusted renderer. `renderedText` is exactly the concatenation of these. */
export interface RenderedSegment {
  id: SegmentId;
  source:
    | { kind: 'copy'; copyId: CopyId }
    | { kind: 'fact'; citation: FactCitation }
    | { kind: 'product'; productId: ProductId; field: string; revision: number };
  text: string;
}

export interface FactCitation {
  factId: FactId;
  key: FactKey;
  revision: number;
  valueHash: ContentHash;
}

/** Why an article could not be rendered — drives abstention and the trace UI. */
export interface FactResolution {
  slot: TemplateSlot;
  key: FactKey;
  resolved: FactSnapshot | null;
  failure: 'missing' | 'revoked' | 'hash_mismatch' | null;
}

// ═══════════════════════════ playbooks & guardrails ═══════════════════════════

export interface SlotSpec {
  name: SlotName;
  /** Reviewed copy — the qualifying question is not free text either. */
  questionCopyId: CopyId;
  /** Closed vocabulary drives deterministic extraction. Required: free-form slots have no
   *  deterministic extraction mechanism, so they are not permitted. */
  values: string[];
  /** Terms that indicate this slot is being answered, e.g. 'size', 'us', 'uk'. */
  cues: string[];
}

export interface ObjectionSpec {
  label: string;
  cues: string[];
  /** The objection may only be answered from this fact. */
  requiredFactKey: FactKey;
}

export interface EscalationTrigger {
  id: string;
  cues: string[];
  reason: string;
}

export interface Playbook {
  id: PlaybookId;
  name: string;
  goal: string;
  triggerIntents: string[];
  requiredSlots: SlotSpec[];
  knownObjections: ObjectionSpec[];
  /** Must be a subset of requiredSlots names — enforced by the seed validator. */
  requireSlotsBeforeRecommend: SlotName[];
  escalationTriggers: EscalationTrigger[];
}

export type Guardrail =
  | { kind: 'forbid_discount_authority'; terms: string[]; authorizedByFactKey: FactKey }
  | { kind: 'require_citation_for_policy_topics'; topics: string[] }
  | { kind: 'escalate_on_trigger'; triggerId: string };

// ═══════════════════════════ brain versions ═══════════════════════════

export interface RetrievalConfig {
  answerThreshold: number;
  ambiguityMargin: number;
  k1: number;
  b: number;
}

/**
 * Everything the runtime needs, fully resolved. Because facts and products are embedded
 * snapshots, `runTurn` is a pure function and an eval is exactly reproducible.
 */
export interface BrainManifest {
  templates: ArticleTemplate[];
  copy: ApprovedCopy[];
  articles: KbArticle[];
  facts: FactSnapshot[];
  products: ProductSnapshot[];
  playbooks: Playbook[];
  guardrails: Guardrail[];
  retrieval: RetrievalConfig;
  engine: EngineVersions;
}

/** IMMUTABLE. Insert-only. A change compiles a new version. */
export interface BrainVersion {
  id: VersionId;
  workspaceId: WorkspaceId;
  botId: BotId;
  parentVersionId: VersionId | null;
  label: string;
  manifest: BrainManifest;
  /** sha256 over canonical JSON of `manifest`. */
  manifestHash: ContentHash;
  /** The patch revision this was compiled from, if any. */
  compiledFromPatch: { patchId: PatchId; patchRevision: number } | null;
  note: string;
  createdAt: Iso8601;
  createdBy: ActorId;
}

/**
 * Live safety overlay. Revocation must take effect WITHOUT recompiling every version, so it
 * is deliberately outside the immutable manifest — and therefore explicitly pinned by
 * generation on every run and eval, so reproducibility is not quietly lost.
 */
export interface RevocationOverlay {
  generation: number;
  revokedFactIds: FactId[];
  updatedAt: Iso8601;
}

// ═══════════════════════════ deployment ═══════════════════════════

/** Discriminated: 'stable with a candidate and canary traffic' is unrepresentable. */
export type DeploymentPosture =
  | { state: 'stable' }
  | { state: 'previewing'; candidateVersionId: VersionId }
  | { state: 'staged'; candidateVersionId: VersionId; canaryBps: Bps };

export interface Deployment {
  workspaceId: WorkspaceId;
  botId: BotId;
  environment: 'production';
  primaryVersionId: VersionId;
  posture: DeploymentPosture;
  /** Monotonic. Every transition compare-and-swaps on this. */
  generation: number;
  updatedAt: Iso8601;
  updatedBy: ActorId;
}

export type DeploymentCommandKind =
  | 'preview'
  | 'stage'
  | 'promote'
  | 'rollback'
  | 'clear_candidate';

/** Immutable log — proves the version transition graph. Rollback is a forward transition. */
export interface DeploymentTransition {
  id: TransitionId;
  workspaceId: WorkspaceId;
  botId: BotId;
  command: DeploymentCommandKind;
  fromPrimaryVersionId: VersionId;
  toPrimaryVersionId: VersionId;
  fromGeneration: number;
  toGeneration: number;
  patchId: PatchId | null;
  evalRunId: EvalRunId | null;
  idempotencyKey: IdempotencyKey;
  actor: ActorId;
  createdAt: Iso8601;
}

// ═══════════════════════════ conversations ═══════════════════════════

export interface Message {
  id: MessageId;
  workspaceId: WorkspaceId;
  conversationId: ConversationId;
  sequence: number;
  role: 'shopper' | 'bot' | 'agent';
  /** PII-redacted at ingest; escaped for display; passed as bounded data, never as instructions. */
  text: string;
  createdAt: Iso8601;
}

export interface Conversation {
  id: ConversationId;
  workspaceId: WorkspaceId;
  botId: BotId;
  externalId: string;
  source: 'demo_playground' | 'scenario_seed' | 'upload';
  dataOrigin: 'scenario_seed' | 'live';
  /** Pinned at start. Promotion affects NEW conversations only — no mid-conversation swap. */
  assignedVersionId: VersionId;
  startedAt: Iso8601;
  endedAt: Iso8601 | null;
}

/** Caller-owned conversation state. The runtime stays pure and returns the transition. */
export interface ConversationState {
  activePlaybookId: PlaybookId | null;
  slots: Record<SlotName, string>;
  turnNumber: number;
  handledObjections: string[];
}

export interface SlotUpdate {
  slot: SlotName;
  from: string | null;
  to: string;
  /** Cue that produced the extraction — deterministic and inspectable. */
  matchedCue: string;
}

// ═══════════════════════════ the decision frame ═══════════════════════════

/**
 * Evidence-bearing actions. `acts` is DERIVED from these for display — the runtime cannot
 * claim a behaviour without emitting the structure that constitutes it.
 */
export type PerformedAction =
  | { kind: 'policy_answer'; articleId: ArticleId; citations: FactCitation[] }
  | { kind: 'recommendation'; productId: ProductId; productRevision: number }
  | { kind: 'alternative'; productId: ProductId; productRevision: number; stockQtyAtDecision: number }
  | { kind: 'slot_question'; slot: SlotName; copyId: CopyId }
  | { kind: 'objection_handled'; label: string; citations: FactCitation[] }
  | { kind: 'escalation'; triggerId: string; reason: string }
  | { kind: 'abstention'; reason: GapReasonCode };

export type Act =
  | 'answered_policy'
  | 'cited_source'
  | 'asked_qualifying'
  | 'offered_alternative'
  | 'handled_objection'
  | 'recommended_product'
  | 'escalated'
  | 'abstained';

/** Terminal disposition, separated from the action taken. */
export type Outcome = 'respond' | 'clarify' | 'escalate' | 'abstain';

export const GAP_REASON_CODES = [
  'below_threshold',
  'missing_required_fact',
  'fact_revoked',
  'ambiguous_tie',
  'out_of_stock_no_alternative',
  'objection_requires_fact',
] as const;
export type GapReasonCode = (typeof GAP_REASON_CODES)[number];

export type ReasonCode =
  | GapReasonCode
  | 'answered_from_article'
  | 'answered_from_product'
  | 'slot_missing'
  | 'out_of_stock_offered_alternative'
  | 'escalation_trigger'
  | 'guardrail_block';

export interface RetrievalCandidate {
  articleId: ArticleId;
  score: number;
  matchedTerms: string[];
  /** Why a high scorer was still unusable. */
  eligibility: 'eligible' | 'unresolvable_facts' | 'below_threshold' | 'ambiguous';
}

export interface ProductCandidate {
  productId: ProductId;
  score: number;
  role: 'considered' | 'recommended' | 'alternative';
  rejectedBecause: string | null;
  stockQtyAtDecision: number;
}

export interface DecisionFrame {
  intent: string;
  playbookId: PlaybookId | null;
  objections: { label: string; matchedCues: string[] }[];
  requiredSlots: SlotName[];
  slotsBefore: Record<SlotName, string>;
  slotUpdates: SlotUpdate[];
  slotsAfter: Record<SlotName, string>;
  missingSlots: SlotName[];
  outcome: Outcome;
  reasonCode: ReasonCode;
  retrieval: {
    candidates: RetrievalCandidate[];
    /** null when the corpus yields no candidate at all — never a sentinel 0 or -Infinity. */
    topScore: number | null;
    secondScore: number | null;
    threshold: number;
    selectedArticleId: ArticleId | null;
    factResolutions: FactResolution[];
  };
  productCandidates: ProductCandidate[];
  actions: PerformedAction[];
  /** Derived from `actions`. Never independently assigned. */
  acts: Act[];
  askedSlot: SlotName | null;
  escalationTriggerId: string | null;
  firedGuardrail: { kind: Guardrail['kind']; blockedSegmentText: string } | null;
  /** Provenance-bearing. renderedText === segments.map(s => s.text).join(''). */
  segments: RenderedSegment[];
  renderedText: string;
  engine: EngineVersions;
  /** v1 is always deterministic. An LLM enhancement layer would require its own contract. */
  engineMode: 'deterministic';
}

export interface RuntimeSnapshotRef {
  versionId: VersionId;
  manifestHash: ContentHash;
  overlayGeneration: number;
}

export interface RuntimeInput {
  manifest: BrainManifest;
  overlay: RevocationOverlay;
  stateBefore: ConversationState;
  shopperMessage: string;
  /** Excludes the current message. */
  history: Pick<Message, 'role' | 'text'>[];
}

export interface RuntimeOutput {
  stateAfter: ConversationState;
  frame: DecisionFrame;
}

export interface BotRun {
  id: BotRunId;
  workspaceId: WorkspaceId;
  botId: BotId;
  conversationId: ConversationId;
  inputMessageId: MessageId;
  outputMessageId: MessageId;
  snapshot: RuntimeSnapshotRef;
  frame: DecisionFrame;
  createdAt: Iso8601;
}

// ═══════════════════════════ gaps & clustering ═══════════════════════════

export interface GapEvent {
  id: GapId;
  workspaceId: WorkspaceId;
  botId: BotId;
  conversationId: ConversationId;
  botRunId: BotRunId;
  versionId: VersionId;
  question: string;
  /** Narrowed: a non-gap reason code is unrepresentable. */
  reasonCode: GapReasonCode;
  topScore: number | null;
  threshold: number;
  createdAt: Iso8601;
}

export interface AnalysisRun {
  id: AnalysisRunId;
  workspaceId: WorkspaceId;
  botId: BotId;
  /** Explicit membership beats a timestamp cutoff, which is ambiguous for equal timestamps. */
  includedGapIds: GapId[];
  algorithmVersion: string;
  configHash: ContentHash;
  createdAt: Iso8601;
}

export interface GapCluster {
  id: ClusterId;
  workspaceId: WorkspaceId;
  analysisRunId: AnalysisRunId;
  /** Derived from top distinguishing terms — not model-authored in deterministic mode. */
  label: string;
  topTerms: string[];
  memberGapIds: GapId[];
  exemplarQuestions: string[];
  /** Fact KEYS the cluster implies are missing. Never fact VALUES. */
  suggestedFactKeys: FactKey[];
  status: 'open' | 'patched' | 'dismissed';
}

// ═══════════════════════════ patches ═══════════════════════════

export type PatchStatus =
  | 'draft'
  | 'awaiting_facts'
  | 'ready_for_eval'
  | 'evaluated'
  | 'approved'
  | 'promoted'
  | 'rolled_back'
  | 'conflicted'
  | 'abandoned';

/** Evidence of DEMAND. Explicitly not evidence of the correct answer. */
export interface PatchEvidence {
  gapEventId: GapId;
  conversationId: ConversationId;
  quotedQuestion: string;
}

export type FactInput =
  | { status: 'unknown'; key: FactKey; policyTaskId: PolicyTaskId | null }
  | {
      status: 'provided';
      key: FactKey;
      value: FactValue;
      provenance: AuthoritativeProvenance;
    };

export interface Patch {
  id: PatchId;
  workspaceId: WorkspaceId;
  botId: BotId;
  clusterId: ClusterId;
  baseVersionId: VersionId;
  observedGeneration: number;
  candidateVersionId: VersionId | null;
  status: PatchStatus;
  /** Optimistic concurrency: every edit bumps this, invalidating approvals and eval runs. */
  revision: number;
  /** The merchant picks a reviewed template and binds facts. They never type prose. */
  proposedArticle: {
    title: string;
    topic: string;
    keywords: string[];
    templateId: TemplateId;
    factBindings: Record<TemplateSlot, FactKey>;
  };
  factInputs: FactInput[];
  evidence: PatchEvidence[];
  /** Hash over behaviour-affecting fields only (article + bindings + fact inputs). */
  behaviorHash: ContentHash;
  /** The exact run that authorises promotion. */
  approvedEvalRunId: EvalRunId | null;
  createdAt: Iso8601;
  createdBy: ActorId;
}

export interface PatchApproval {
  id: string;
  workspaceId: WorkspaceId;
  patchId: PatchId;
  /** Signs revision AND content AND the eval run — restoring identical content cannot
   *  resurrect a stale approval, and preflight cannot pick up an unrelated passing run. */
  patchRevision: number;
  behaviorHash: ContentHash;
  candidateVersionId: VersionId;
  candidateManifestHash: ContentHash;
  evalRunId: EvalRunId;
  evalSummaryHash: ContentHash;
  decision: 'approved' | 'rejected';
  actor: ActorId;
  comment: string;
  createdAt: Iso8601;
}

// ═══════════════════════════ evaluation ═══════════════════════════

/**
 * Text matching is frozen so the browser and server runners cannot disagree:
 * NFKC normalize → lowercase → strip punctuation to single spaces → trim → whole-word match.
 * Implemented once in core/evals/normalize.ts and used by every text assertion.
 */
export type Assertion =
  | { kind: 'must_cite_fact'; factKey: FactKey }
  | { kind: 'must_cite_article'; articleId: ArticleId }
  | { kind: 'must_mention_all'; values: string[] }
  | { kind: 'must_not_contain'; values: string[] }
  | { kind: 'must_have_outcome'; outcome: Outcome }
  /**
   * Pins WHY, not just what. `must_have_outcome('abstain')` cannot tell
   * `below_threshold` from `fact_revoked` from `missing_required_fact` — but the reason
   * code is the honest signal the entire gap pipeline is built on, and "it abstained" for
   * an unintended reason is a different product than the one we claim to ship.
   */
  | { kind: 'must_have_reason_code'; reasonCode: ReasonCode }
  | { kind: 'must_perform_act'; act: Act }
  | { kind: 'must_not_perform_act'; act: Act }
  | { kind: 'must_ask_slot'; slot: SlotName }
  | { kind: 'must_offer_in_stock_alternative' }
  | { kind: 'must_escalate'; triggerId: string }
  /**
   * Structural, therefore deterministic: passes iff every 'fact' segment carries a valid
   * citation, every citation resolves in the pinned snapshot, and renderedText equals the
   * concatenation of segments. Replaces the undecidable "no policy-shaped sentence".
   */
  | { kind: 'all_policy_segments_grounded' };

/** Assertions must say which turn they judge — otherwise their meaning is undefined. */
export interface ScopedAssertion {
  scope: 'final' | 'any' | { turn: number };
  assertion: Assertion;
}

/** Immutable snapshot inside a suite version. */
export interface Scenario {
  id: ScenarioId;
  name: string;
  playbookId: PlaybookId | null;
  shopperUtterances: string[];
  initialSlots: Record<SlotName, string>;
  assertions: ScopedAssertion[];
  origin: 'seed' | 'from_gap' | 'merchant';
}

export interface EvalSuite {
  id: SuiteId;
  workspaceId: WorkspaceId;
  botId: BotId;
  name: string;
  currentVersionId: SuiteVersionId;
}

/** IMMUTABLE: contains scenario snapshots, so "the frozen suite" is genuinely frozen. */
export interface EvalSuiteVersion {
  id: SuiteVersionId;
  suiteId: SuiteId;
  workspaceId: WorkspaceId;
  revision: number;
  scenarios: Scenario[];
  contentHash: ContentHash;
  createdAt: Iso8601;
}

export interface AssertionResult {
  assertion: ScopedAssertion;
  passed: boolean;
  /** Structured evidence — the comparison UI needs more than a message. */
  evidence: {
    turnIndex: number | null;
    expected: string;
    actual: string;
    segmentIds: SegmentId[];
    citations: FactCitation[];
  };
  detail: string;
}

export interface EvalResult {
  scenarioId: ScenarioId;
  variant: 'base' | 'candidate';
  frames: DecisionFrame[];
  assertionResults: AssertionResult[];
  passed: boolean;
}

export interface EvalSummary {
  totalScenarios: number;
  basePassCount: number;
  candidatePassCount: number;
  fixedScenarioIds: ScenarioId[];
  /** Non-empty ⇒ promotion is BLOCKED. Not a warning, not overridable. */
  regressedScenarioIds: ScenarioId[];
  unchangedPassScenarioIds: ScenarioId[];
  unchangedFailScenarioIds: ScenarioId[];
}

export interface EvalRun {
  id: EvalRunId;
  workspaceId: WorkspaceId;
  botId: BotId;
  patchId: PatchId | null;
  patchRevision: number | null;
  base: RuntimeSnapshotRef;
  candidate: RuntimeSnapshotRef | null;
  suiteVersionId: SuiteVersionId;
  suiteContentHash: ContentHash;
  engine: EngineVersions;
  results: EvalResult[];
  summary: EvalSummary;
  summaryHash: ContentHash;
  createdAt: Iso8601;
}

// ═══════════════════════════ operations, audit, usage ═══════════════════════════

export type OpErrorCode =
  | 'conflict'
  | 'precondition_failed'
  | 'forbidden'
  | 'not_found'
  | 'invalid'
  | 'blocked_by_regression'
  | 'missing_required_facts'
  | 'immutable';

export type OpResult<T> =
  | { ok: true; value: T; replayed?: boolean }
  | { ok: false; code: OpErrorCode; message: string; detail?: unknown };

export interface PreflightCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface PreflightReport {
  ok: boolean;
  checks: PreflightCheck[];
}

export interface AuditEvent {
  id: string;
  workspaceId: WorkspaceId;
  actor: ActorId;
  action: string;
  objectType: string;
  objectId: string;
  beforeHash: ContentHash | null;
  afterHash: ContentHash | null;
  meta: Record<string, unknown>;
  createdAt: Iso8601;
}

export interface UsageEvent {
  id: string;
  workspaceId: WorkspaceId;
  eventType: 'chat_turn' | 'conversation_analyzed' | 'eval_run' | 'patch_promoted';
  quantity: number;
  sourceType: string;
  sourceId: string;
  occurredAt: Iso8601;
}

// ═══════════════════════════ storage port ═══════════════════════════

/**
 * One contract, two implementations (IndexedDbWorkspaceStore for public /demo,
 * PostgresWorkspaceStore for authenticated /app). Both must pass the SAME conformance
 * suite in tests/stores/conformance — that suite is what prevents semantic drift.
 *
 * Concurrency-critical work is expressed as COMMANDS, not CRUD, so that preflight and the
 * compare-and-swap happen in one transaction and cannot be reimplemented three ways.
 *
 * Ordering is specified, not incidental: every list* returns ascending by (createdAt, id).
 * Messages are ascending by sequence.
 */
export interface WorkspaceStore {
  readonly context: StoreContext;

  getWorkspace(): Promise<Workspace>;
  getBot(): Promise<Bot>;

  // ── knowledge ──
  listFacts(): Promise<PolicyFact[]>;
  /** Applies the frozen resolution rule above. */
  resolveApprovedFact(key: FactKey, at: Iso8601): Promise<PolicyFact | null>;
  /** Exact pinned lookup — required to verify a FactRef without scanning. */
  getFactByRef(ref: FactRef): Promise<PolicyFact | null>;
  /** INSERT-ONLY. Re-writing an existing (key, revision) fails with 'immutable'. */
  insertFactRevision(fact: PolicyFact): Promise<OpResult<PolicyFact>>;
  listSources(): Promise<ProvenanceSource[]>;
  insertSource(s: ProvenanceSource): Promise<OpResult<ProvenanceSource>>;
  listPolicyTasks(): Promise<PolicyTask[]>;
  upsertPolicyTask(t: PolicyTask): Promise<OpResult<PolicyTask>>;

  getOverlay(): Promise<RevocationOverlay>;
  revokeFact(input: {
    factId: FactId;
    expectedOverlayGeneration: number;
    idempotencyKey: IdempotencyKey;
  }): Promise<OpResult<RevocationOverlay>>;

  // ── versions ──
  getVersion(id: VersionId): Promise<BrainVersion | null>;
  listVersions(): Promise<BrainVersion[]>;
  /** INSERT-ONLY. Versions are immutable. */
  insertVersion(v: BrainVersion): Promise<OpResult<BrainVersion>>;

  // ── deployment (commands only — no raw pointer writes) ──
  getDeployment(): Promise<Deployment>;
  listTransitions(): Promise<DeploymentTransition[]>;
  previewCandidate(cmd: DeploymentCommand): Promise<OpResult<Deployment>>;
  stageCandidate(cmd: DeploymentCommand & { canaryBps: Bps }): Promise<OpResult<Deployment>>;
  /**
   * Performs preflight AND the generation CAS in ONE transaction, so a fact cannot be
   * revoked between the check and the swap. Returns the full report on failure.
   */
  promoteCandidate(
    cmd: DeploymentCommand & { patchId: PatchId; evalRunId: EvalRunId }
  ): Promise<OpResult<{ deployment: Deployment; preflight: PreflightReport }>>;
  rollbackTo(
    cmd: Omit<DeploymentCommand, 'candidateVersionId'> & { targetVersionId: VersionId }
  ): Promise<OpResult<Deployment>>;

  // ── conversations ──
  listConversations(): Promise<Conversation[]>;
  getConversation(id: ConversationId): Promise<Conversation | null>;
  startConversation(c: Conversation): Promise<OpResult<Conversation>>;
  listMessages(conversationId: ConversationId): Promise<Message[]>;
  /**
   * ATOMIC: shopper message + bot message + BotRun + optional GapEvent + audit + usage in
   * one transaction, keyed by idempotencyKey. Sequence numbers are assigned by the store,
   * never by the caller. This is what makes "replay does not duplicate" true.
   */
  recordChatTurn(input: {
    conversationId: ConversationId;
    shopperText: string;
    frame: DecisionFrame;
    snapshot: RuntimeSnapshotRef;
    stateAfter: ConversationState;
    idempotencyKey: IdempotencyKey;
  }): Promise<OpResult<{ botRun: BotRun; gap: GapEvent | null; messages: Message[] }>>;

  listBotRuns(): Promise<BotRun[]>;
  getConversationState(id: ConversationId): Promise<ConversationState>;

  // ── gaps ──
  listGapEvents(): Promise<GapEvent[]>;
  listClusters(): Promise<GapCluster[]>;
  listAnalysisRuns(): Promise<AnalysisRun[]>;
  saveAnalysis(run: AnalysisRun, clusters: GapCluster[]): Promise<OpResult<AnalysisRun>>;
  setClusterStatus(id: ClusterId, status: GapCluster['status']): Promise<OpResult<GapCluster>>;

  // ── patches ──
  listPatches(): Promise<Patch[]>;
  getPatch(id: PatchId): Promise<Patch | null>;
  createPatch(p: Patch): Promise<OpResult<Patch>>;
  /** Optimistic concurrency — a stale expectedRevision returns 'conflict'. */
  updatePatch(input: {
    patchId: PatchId;
    expectedRevision: number;
    mutate: (current: Patch) => Patch;
  }): Promise<OpResult<Patch>>;
  putApproval(a: PatchApproval): Promise<OpResult<PatchApproval>>;
  listApprovals(patchId: PatchId): Promise<PatchApproval[]>;

  // ── evaluation ──
  listSuites(): Promise<EvalSuite[]>;
  getSuiteVersion(id: SuiteVersionId): Promise<EvalSuiteVersion | null>;
  listSuiteVersions(suiteId: SuiteId): Promise<EvalSuiteVersion[]>;
  /** Publishing a new suite version is insert-only and bumps EvalSuite.currentVersionId. */
  publishSuiteVersion(v: EvalSuiteVersion): Promise<OpResult<EvalSuiteVersion>>;
  listEvalRuns(): Promise<EvalRun[]>;
  insertEvalRun(r: EvalRun): Promise<OpResult<EvalRun>>;

  // ── observability ──
  listAudit(): Promise<AuditEvent[]>;
  listUsage(): Promise<UsageEvent[]>;
}

export interface DeploymentCommand {
  candidateVersionId: VersionId;
  expectedGeneration: number;
  idempotencyKey: IdempotencyKey;
}

/** Demo-only affordances live here so the Postgres adapter never has to fake conformance. */
export interface DemoWorkspaceStore extends WorkspaceStore {
  reset(): Promise<void>;
  seedManifestHash(): Promise<ContentHash>;
}
