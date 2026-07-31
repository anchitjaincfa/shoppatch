/**
 * Minimal literal fixtures for the store conformance suite.
 *
 * Deliberately independent of src/core/seed and src/core/runtime: the store suite must be
 * able to fail on its own, and must not start passing or failing because someone else's
 * corpus changed. Everything here is the smallest well-typed value that satisfies the
 * frozen contracts.
 */

import { ENGINE } from '@/core/engine-version';
import { canonicalHash } from '@/core/hash';
import { computeSummaryHash, runEval, summarizeResults } from '@/core/evals';
import {
  actorId,
  analysisRunId,
  articleId,
  botId,
  clusterId,
  copyId,
  conversationId,
  evalRunId,
  factId,
  factKey,
  gapId,
  idempotencyKey,
  iso,
  patchId,
  playbookId,
  policyTaskId,
  scenarioId,
  sourceId,
  suiteId,
  suiteVersionId,
  templateId,
  templateSlot,
  versionId,
  workspaceId,
} from '@/core/ids';
import type {
  Actor,
  AnalysisRun,
  AuthoritativeProvenance,
  Bot,
  BrainManifest,
  BrainVersion,
  ContentHash,
  Conversation,
  DecisionFrame,
  EvalResult,
  EvalRun,
  FactKey,
  FactSnapshot,
  FactValue,
  GapCluster,
  GapId,
  Iso8601,
  EvalSuiteVersion,
  Patch,
  PatchApproval,
  PolicyFact,
  PolicyTask,
  ProvenanceSource,
  ReasonCode,
  RevocationOverlay,
  RuntimeSnapshotRef,
  Scenario,
  SlotName,
  StoreContext,
  TemplateSlot,
  VersionId,
} from '@/core/types';
import { canonicalSuiteContentHash, type StoreSeed } from '@/store/semantics';

// ── clock ────────────────────────────────────────────────────────────────────

const EPOCH = Date.parse('2026-01-01T00:00:00.000Z');

/** Fixture timestamps, `seconds` after a fixed epoch, so ordering assertions are exact. */
export function at(seconds: number): Iso8601 {
  return iso(new Date(EPOCH + seconds * 1000).toISOString());
}

/**
 * Store clock: advances 1s per call and starts well after every fixture timestamp, so
 * store-assigned createdAt values always sort after caller-supplied ones.
 */
export function testClock(): () => number {
  let t = EPOCH + 1_000_000_000;
  return () => {
    const value = t;
    t += 1000;
    return value;
  };
}

// ── tenancy ──────────────────────────────────────────────────────────────────

export const WORKSPACE_ID = workspaceId('ws_demo');
export const BOT_ID = botId('bot_demo');
export const SEED_VERSION_ID = versionId('ver_seed');

export const ACTOR: Actor = {
  id: actorId('act_owner'),
  displayName: 'Reference Owner',
  role: 'agency_owner',
};

export const CONTEXT: StoreContext = {
  workspaceId: WORKSPACE_ID,
  botId: BOT_ID,
  actor: ACTOR,
};

export const ATTESTATION: AuthoritativeProvenance = {
  kind: 'merchant_attestation',
  attestedBy: ACTOR.id,
  attestedAt: at(0),
  note: 'reference fixture',
};

// ── manifests & versions ─────────────────────────────────────────────────────

/**
 * A runnable manifest. The store now DECIDES turns rather than recording a caller's frame,
 * so fixtures have to give the runtime something real to work with: approved copy for the
 * abstention and escalation paths, a template, an article bound to a fact, and the fact
 * snapshot itself. Small, but genuinely exercised end to end.
 *
 * With this manifest the runtime answers "what is your return window" from the article,
 * abstains with 'below_threshold' on an unrelated question, and escalates on "manager".
 */
export const RETURNS_WINDOW_KEY = 'returns.window';
export const SHIPPING_INTERNATIONAL_KEY = 'shipping.international';

/**
 * `shipping: true` adds a SECOND article — the one a patch would add — so a candidate
 * manifest can genuinely answer a question the base manifest genuinely cannot. That is what
 * makes a 'fixed' scenario, and therefore a non-vacuous eval run, expressible here at all:
 * the store now RE-EXECUTES every run it is handed, so a fixture cannot simply assert an
 * outcome it never produced.
 */
export function makeManifest(
  facts: FactSnapshot[] = [],
  options: { shipping?: boolean } = {}
): BrainManifest {
  return {
    templates: [
      {
        id: templateId('tpl_policy'),
        name: 'policy answer',
        topic: 'returns',
        nodes: [
          { kind: 'copy', copyId: copyId('copy.policy.returns_intro') },
          { kind: 'fact', slot: templateSlot('window') },
        ],
        factSlots: [{ slot: templateSlot('window'), accepts: ['window'] }],
        productSlots: [],
      },
      ...(options.shipping
        ? [
            {
              id: templateId('tpl_shipping'),
              name: 'international shipping answer',
              topic: 'shipping',
              nodes: [
                { kind: 'copy' as const, copyId: copyId('copy.policy.shipping_intro') },
                { kind: 'fact' as const, slot: templateSlot('intl') },
              ],
              factSlots: [
                { slot: templateSlot('intl'), accepts: ['boolean' as const] },
              ],
              productSlots: [],
            },
          ]
        : []),
    ],
    copy: [
      { id: copyId('copy.fallback.generic'), text: 'I do not want to guess on that.' },
      { id: copyId('copy.escalation.handoff'), text: 'Let me get a human to help.' },
      { id: copyId('copy.policy.returns_intro'), text: 'Our return window is ' },
      ...(options.shipping
        ? [{ id: copyId('copy.policy.shipping_intro'), text: 'International shipping: ' }]
        : []),
    ],
    articles: [
      {
        id: articleId('art_returns'),
        workspaceId: WORKSPACE_ID,
        title: 'Return window',
        topic: 'returns',
        keywords: ['return', 'returns', 'window', 'refund'],
        templateId: templateId('tpl_policy'),
        factBindings: { [templateSlot('window')]: factKey(RETURNS_WINDOW_KEY) },
        createdAt: at(0),
      },
      ...(options.shipping
        ? [
            {
              id: articleId('art_shipping'),
              workspaceId: WORKSPACE_ID,
              title: 'International shipping',
              topic: 'shipping',
              keywords: ['ship', 'shipping', 'international', 'antarctica'],
              templateId: templateId('tpl_shipping'),
              factBindings: {
                [templateSlot('intl')]: factKey(SHIPPING_INTERNATIONAL_KEY),
              },
              createdAt: at(0),
            },
          ]
        : []),
    ],
    facts,
    products: [],
    playbooks: [
      {
        id: playbookId('pb_general'),
        name: 'general',
        goal: 'help the shopper',
        triggerIntents: ['general'],
        requiredSlots: [],
        knownObjections: [],
        requireSlotsBeforeRecommend: [],
        escalationTriggers: [
          { id: 'esc_manager', cues: ['manager', 'human'], reason: 'asked for a manager' },
        ],
      },
    ],
    guardrails: [],
    retrieval: { answerThreshold: 0.1, ambiguityMargin: 0.05, k1: 1.2, b: 0.75 },
    engine: ENGINE,
  };
}

/** Messages whose runtime outcome this fixture set relies on. */
export const ANSWERABLE_QUESTION = 'what is your return window';
export const UNANSWERABLE_QUESTION = 'do you ship to antarctica';
export const ESCALATING_QUESTION = 'can I speak to a manager';

/** The fact the seed manifest's article binds, and which the seed store already contains. */
export function returnsWindowFact(days = 30) {
  return makeApprovedFact({
    key: RETURNS_WINDOW_KEY,
    revision: 1,
    value: { type: 'window', days },
  });
}

/** The fact a patch would authorize: the answer the base version does not have. */
export function shippingInternationalFact(value = true) {
  return makeApprovedFact({
    key: SHIPPING_INTERNATIONAL_KEY,
    revision: 1,
    value: { type: 'boolean', value },
  });
}

export function makeVersion(input: {
  id: string;
  parentVersionId?: VersionId | null;
  label?: string;
  manifest?: BrainManifest;
  compiledFromPatch?: BrainVersion['compiledFromPatch'];
  createdAt?: Iso8601;
  /** Set to break the manifestHash on purpose. */
  manifestHash?: ContentHash;
}): BrainVersion {
  const manifest = input.manifest ?? makeManifest();
  return {
    id: versionId(input.id),
    workspaceId: WORKSPACE_ID,
    botId: BOT_ID,
    parentVersionId: input.parentVersionId ?? null,
    label: input.label ?? input.id,
    manifest,
    manifestHash: input.manifestHash ?? canonicalHash(manifest),
    compiledFromPatch: input.compiledFromPatch ?? null,
    note: '',
    createdAt: input.createdAt ?? at(0),
    createdBy: ACTOR.id,
  };
}

/** The seed version embeds the returns fact, so the seeded bot can actually answer. */
export const SEED_VERSION = makeVersion({
  id: 'ver_seed',
  label: 'seed',
  createdAt: at(0),
  manifest: makeManifest([snapshotOf(returnsWindowFact())]),
});

export const WORKSPACE = {
  id: WORKSPACE_ID,
  agencyId: 'agency_demo',
  name: 'Reference Workspace',
  slug: 'reference',
  dataOrigin: 'scenario_seed',
  createdAt: at(0),
} as const;

export const BOT: Bot = {
  id: BOT_ID,
  workspaceId: WORKSPACE_ID,
  name: 'Reference Bot',
  runtimeType: 'shoppatch_deterministic',
  createdAt: at(0),
};

export function makeSeed(): StoreSeed {
  return { workspace: { ...WORKSPACE }, bot: { ...BOT }, primaryVersion: SEED_VERSION };
}

// ── a SECOND tenant, for isolation tests ─────────────────────────────────────

export const OTHER_WORKSPACE_ID = workspaceId('ws_other');
export const OTHER_BOT_ID = botId('bot_other');

export const OTHER_CONTEXT: StoreContext = {
  workspaceId: OTHER_WORKSPACE_ID,
  botId: OTHER_BOT_ID,
  actor: ACTOR,
};

export function makeOtherSeed(): StoreSeed {
  const primaryVersion: BrainVersion = {
    ...SEED_VERSION,
    id: versionId('ver_other_seed'),
    workspaceId: OTHER_WORKSPACE_ID,
    botId: OTHER_BOT_ID,
  };
  return {
    workspace: { ...WORKSPACE, id: OTHER_WORKSPACE_ID, name: 'Other Workspace', slug: 'other' },
    bot: { ...BOT, id: OTHER_BOT_ID, workspaceId: OTHER_WORKSPACE_ID },
    primaryVersion,
  };
}

// ── facts ────────────────────────────────────────────────────────────────────

type ApprovedFact = Extract<PolicyFact, { status: 'approved' | 'superseded' }>;

export function makeApprovedFact(input: {
  key: string;
  revision: number;
  value?: FactValue;
  status?: 'approved' | 'superseded';
  effectiveFrom?: Iso8601;
  effectiveTo?: Iso8601 | null;
  createdAt?: Iso8601;
  id?: string;
}): ApprovedFact {
  const value: FactValue = input.value ?? { type: 'window', days: 30 };
  return {
    status: input.status ?? 'approved',
    id: factId(input.id ?? `fact_${input.key}_${input.revision}`),
    workspaceId: WORKSPACE_ID,
    key: factKey(input.key),
    revision: input.revision,
    value,
    provenance: ATTESTATION,
    valueHash: canonicalHash(value),
    effectiveFrom: input.effectiveFrom ?? at(0),
    effectiveTo: input.effectiveTo ?? null,
    createdAt: input.createdAt ?? at(0),
    createdBy: ACTOR.id,
  };
}

export function makeUnapprovedFact(input: {
  key: string;
  revision: number;
  status: 'draft' | 'revoked';
  value?: FactValue;
  effectiveFrom?: Iso8601;
  effectiveTo?: Iso8601 | null;
  createdAt?: Iso8601;
}): PolicyFact {
  const value: FactValue = input.value ?? { type: 'window', days: 30 };
  return {
    status: input.status,
    id: factId(`fact_${input.key}_${input.revision}`),
    workspaceId: WORKSPACE_ID,
    key: factKey(input.key),
    revision: input.revision,
    value,
    provenance: ATTESTATION,
    valueHash: canonicalHash(value),
    effectiveFrom: input.effectiveFrom ?? at(0),
    effectiveTo: input.effectiveTo ?? null,
    createdAt: input.createdAt ?? at(0),
    createdBy: ACTOR.id,
  };
}

export function snapshotOf(fact: ApprovedFact): FactSnapshot {
  return {
    factId: fact.id,
    key: fact.key,
    revision: fact.revision,
    value: fact.value,
    valueHash: fact.valueHash,
    provenance: fact.provenance,
  };
}

export function makeSource(input: { id: string; addedAt?: Iso8601 }): ProvenanceSource {
  return {
    id: sourceId(input.id),
    workspaceId: WORKSPACE_ID,
    kind: 'approved_document',
    label: 'Carrier agreement',
    detail: 'pasted contract text',
    addedBy: ACTOR.id,
    addedAt: input.addedAt ?? at(0),
  };
}

export function makePolicyTask(input: {
  id: string;
  factKey?: string;
  status?: PolicyTask['status'];
}): PolicyTask {
  return {
    id: policyTaskId(input.id),
    workspaceId: WORKSPACE_ID,
    factKey: factKey(input.factKey ?? SHIPPING_INTERNATIONAL_KEY),
    raisedByClusterId: null,
    raisedByPatchId: null,
    status: input.status ?? 'open',
    assignedTo: null,
    createdAt: at(0),
    resolvedFactId: null,
  };
}

// ── conversations & frames ───────────────────────────────────────────────────

export function makeConversation(input: {
  id: string;
  assignedVersionId?: VersionId;
  startedAt?: Iso8601;
}): Conversation {
  return {
    id: conversationId(input.id),
    workspaceId: WORKSPACE_ID,
    botId: BOT_ID,
    externalId: input.id,
    source: 'demo_playground',
    dataOrigin: 'scenario_seed',
    assignedVersionId: input.assignedVersionId ?? SEED_VERSION_ID,
    startedAt: input.startedAt ?? at(0),
    endedAt: null,
  };
}

export function makeSnapshotRef(over: Partial<RuntimeSnapshotRef> = {}): RuntimeSnapshotRef {
  return {
    versionId: SEED_VERSION_ID,
    manifestHash: SEED_VERSION.manifestHash,
    overlayGeneration: 0,
    ...over,
  };
}

export function makeFrame(over: Partial<DecisionFrame> = {}): DecisionFrame {
  return {
    intent: 'policy_question',
    playbookId: null,
    objections: [],
    requiredSlots: [],
    slotsBefore: {} as Record<SlotName, string>,
    slotUpdates: [],
    slotsAfter: {} as Record<SlotName, string>,
    missingSlots: [],
    outcome: 'respond',
    reasonCode: 'answered_from_article' as ReasonCode,
    retrieval: {
      candidates: [],
      topScore: 0.9,
      secondScore: null,
      threshold: 0.5,
      selectedArticleId: null,
      factResolutions: [],
    },
    productCandidates: [],
    actions: [],
    acts: [],
    askedSlot: null,
    escalationTriggerId: null,
    firedGuardrail: null,
    segments: [],
    renderedText: 'reference answer',
    engine: ENGINE,
    engineMode: 'deterministic',
    ...over,
  };
}

// ── gaps & analysis ──────────────────────────────────────────────────────────

export function makeAnalysisRun(input: {
  id: string;
  includedGapIds?: GapId[];
  createdAt?: Iso8601;
}): AnalysisRun {
  return {
    id: analysisRunId(input.id),
    workspaceId: WORKSPACE_ID,
    botId: BOT_ID,
    includedGapIds: input.includedGapIds ?? [],
    algorithmVersion: 'cluster-1.0.0',
    configHash: canonicalHash({ algorithm: 'cluster-1.0.0' }),
    createdAt: input.createdAt ?? at(0),
  };
}

export function makeCluster(input: {
  id: string;
  analysisRunId: string;
  memberGapIds?: GapId[];
  status?: GapCluster['status'];
}): GapCluster {
  return {
    id: clusterId(input.id),
    workspaceId: WORKSPACE_ID,
    analysisRunId: analysisRunId(input.analysisRunId),
    label: 'international shipping',
    topTerms: ['ship', 'international'],
    memberGapIds: input.memberGapIds ?? [gapId('gap_a'), gapId('gap_b')],
    exemplarQuestions: ['do you ship to canada?'],
    suggestedFactKeys: [factKey('shipping.international')],
    status: input.status ?? 'open',
  };
}

// ── patches, approvals, eval runs ────────────────────────────────────────────

export function makePatch(input: {
  id: string;
  clusterId: string;
  baseVersionId: VersionId;
  observedGeneration?: number;
  factKeys?: string[];
  title?: string;
  createdAt?: Iso8601;
}): Patch {
  const keys = (input.factKeys ?? ['shipping.international']).map(factKey);
  const bindings: Record<TemplateSlot, FactKey> = {};
  keys.forEach((k, i) => {
    bindings[templateSlot(`slot_${i}`)] = k;
  });
  return {
    id: patchId(input.id),
    workspaceId: WORKSPACE_ID,
    botId: BOT_ID,
    clusterId: clusterId(input.clusterId),
    baseVersionId: input.baseVersionId,
    observedGeneration: input.observedGeneration ?? 0,
    candidateVersionId: null,
    status: 'draft',
    revision: 0,
    proposedArticle: {
      title: input.title ?? 'International shipping',
      topic: 'shipping',
      keywords: ['shipping', 'international'],
      templateId: templateId('tpl_policy'),
      factBindings: bindings,
    },
    factInputs: keys.map((key) => ({
      status: 'provided' as const,
      key,
      value: { type: 'boolean' as const, value: true },
      provenance: ATTESTATION,
    })),
    evidence: [],
    // Recomputed by the store; a placeholder here proves the store derives it.
    behaviorHash: canonicalHash('placeholder'),
    approvedEvalRunId: null,
    createdAt: input.createdAt ?? at(0),
    createdBy: ACTOR.id,
  };
}

/**
 * ── EVAL RUNS ARE EXECUTED HERE, NOT DESCRIBED ───────────────────────────────
 *
 * The store re-runs every EvalRun it is handed and stores what IT observed, so a fixture
 * that merely asserted `passed: true` would be refused — which is exactly the point of the
 * check. `executeEvalRun` therefore drives the real `runEval` over the real manifests, and
 * the outcomes below are properties of the fixture corpus rather than of this file:
 *
 *   scn_stable  ('what is your return window')  base ANSWERS  — the seed manifest binds it
 *   scn_gap     ('do you ship to antarctica')   base ABSTAINS — no article covers it
 *
 * A candidate built with `{ shipping: true }` plus the shipping fact FIXES scn_gap and keeps
 * scn_stable passing. A candidate that drops the returns fact REGRESSES scn_stable. Both are
 * real behaviour changes the runner discovers, not labels this file applies.
 */
export function executeEvalRun(input: {
  id: string;
  patchId: string;
  patchRevision: number;
  baseVersion: BrainVersion;
  candidateVersion?: BrainVersion | null;
  suiteVersion: EvalSuiteVersion;
  overlay?: RevocationOverlay;
  createdAt?: Iso8601;
}): EvalRun {
  const overlay: RevocationOverlay = input.overlay ?? {
    generation: 0,
    revokedFactIds: [],
    updatedAt: at(0),
  };
  const variant = (version: BrainVersion) => ({
    versionId: version.id,
    manifest: version.manifest,
    manifestHash: version.manifestHash,
    overlay,
  });
  return runEval({
    id: evalRunId(input.id),
    workspaceId: WORKSPACE_ID,
    botId: BOT_ID,
    base: variant(input.baseVersion),
    candidate: input.candidateVersion ? variant(input.candidateVersion) : null,
    suiteVersion: input.suiteVersion,
    patchId: patchId(input.patchId),
    patchRevision: input.patchRevision,
    createdAt: input.createdAt ?? at(0),
  });
}

/** Per-scenario truth table for a FABRICATED run — see `fabricateEvalRun`. */
export interface ScenarioOutcome {
  id: string;
  basePassed: boolean;
  candidatePassed: boolean;
}

function evalResult(id: string, variant: 'base' | 'candidate', passed: boolean): EvalResult {
  return {
    scenarioId: scenarioId(id),
    variant,
    frames: [],
    assertionResults: [],
    passed,
  };
}

/**
 * A run that was never executed: INVENTED per-scenario verdicts, with the partition and the
 * summary hash derived from them so that every hash in it checks out against every other.
 *
 * This is precisely the artefact an attacker with a store handle would construct — internal
 * consistency is free — and it exists here so the suite can prove the store refuses it.
 */
export function fabricateEvalRun(input: {
  id: string;
  patchId: string;
  patchRevision: number;
  base: RuntimeSnapshotRef;
  candidate: RuntimeSnapshotRef;
  scenarios?: ScenarioOutcome[];
  suiteVersionId?: string;
  suiteContentHash?: ContentHash;
  createdAt?: Iso8601;
}): EvalRun {
  const scenarios: ScenarioOutcome[] = input.scenarios ?? [
    { id: SCN_STABLE, basePassed: true, candidatePassed: true },
    { id: SCN_GAP, basePassed: false, candidatePassed: true },
  ];

  const results: EvalResult[] = [
    ...scenarios.map((s) => evalResult(s.id, 'base', s.basePassed)),
    ...scenarios.map((s) => evalResult(s.id, 'candidate', s.candidatePassed)),
  ];
  const summary = summarizeResults(
    scenarios.map((s) => scenarioId(s.id)),
    new Map(scenarios.map((s) => [scenarioId(s.id), s.basePassed])),
    new Map(scenarios.map((s) => [scenarioId(s.id), s.candidatePassed]))
  );

  const suiteVersion = suiteVersionId(input.suiteVersionId ?? 'sv_1');
  const suiteContentHash = input.suiteContentHash ?? canonicalHash({ suite: 'sv_1' });

  return {
    id: evalRunId(input.id),
    workspaceId: WORKSPACE_ID,
    botId: BOT_ID,
    patchId: patchId(input.patchId),
    patchRevision: input.patchRevision,
    base: input.base,
    candidate: input.candidate,
    suiteVersionId: suiteVersion,
    suiteContentHash,
    engine: ENGINE,
    results,
    summary,
    summaryHash: computeSummaryHash({
      base: input.base,
      candidate: input.candidate,
      suiteVersionId: suiteVersion,
      suiteContentHash,
      summary,
      results,
    }),
    createdAt: input.createdAt ?? at(0),
  };
}

export function makeApproval(input: {
  id: string;
  patchId: string;
  patchRevision: number;
  behaviorHash: ContentHash;
  candidateVersionId: VersionId;
  candidateManifestHash: ContentHash;
  evalRunId: string;
  evalSummaryHash: ContentHash;
  decision?: PatchApproval['decision'];
  createdAt?: Iso8601;
}): PatchApproval {
  return {
    id: input.id,
    workspaceId: WORKSPACE_ID,
    patchId: patchId(input.patchId),
    patchRevision: input.patchRevision,
    behaviorHash: input.behaviorHash,
    candidateVersionId: input.candidateVersionId,
    candidateManifestHash: input.candidateManifestHash,
    evalRunId: evalRunId(input.evalRunId),
    evalSummaryHash: input.evalSummaryHash,
    decision: input.decision ?? 'approved',
    actor: ACTOR.id,
    comment: 'looks right',
    createdAt: input.createdAt ?? at(0),
  };
}

/**
 * A suite the store will actually accept: non-empty, every scenario asserting something, and
 * a contentHash in the store's normative scope. Both scenarios are answerable questions —
 * one the seed manifest can answer today, one it cannot — so a run over this suite says
 * something about the corpus rather than passing vacuously.
 */
export const SCN_STABLE = 'scn_stable';
export const SCN_GAP = 'scn_gap';

export function makeSuiteScenarios(): Scenario[] {
  return [
    {
      id: scenarioId(SCN_STABLE),
      name: 'answers the return window it has always known',
      playbookId: null,
      shopperUtterances: [ANSWERABLE_QUESTION],
      initialSlots: {} as Record<SlotName, string>,
      assertions: [
        { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
        {
          scope: 'final',
          assertion: { kind: 'must_cite_fact', factKey: factKey(RETURNS_WINDOW_KEY) },
        },
      ],
      origin: 'seed',
    },
    {
      id: scenarioId(SCN_GAP),
      name: 'answers international shipping once it is authorized',
      playbookId: null,
      shopperUtterances: [UNANSWERABLE_QUESTION],
      initialSlots: {} as Record<SlotName, string>,
      assertions: [
        { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
      ],
      origin: 'seed',
    },
  ];
}

export function makeSuiteVersion(input: {
  id: string;
  suiteId: string;
  revision?: number;
  scenarios?: Scenario[];
  /** Set to break the contentHash on purpose. */
  contentHash?: ContentHash;
}): EvalSuiteVersion {
  const scenarios = input.scenarios ?? makeSuiteScenarios();
  return {
    id: suiteVersionId(input.id),
    suiteId: suiteId(input.suiteId),
    workspaceId: WORKSPACE_ID,
    revision: input.revision ?? 1,
    scenarios,
    contentHash: input.contentHash ?? canonicalSuiteContentHash(scenarios),
    createdAt: at(0),
  };
}

// ── misc ─────────────────────────────────────────────────────────────────────

let keyCounter = 0;
/** Unique idempotency key — replay tests supply their own key explicitly. */
export function freshKey(prefix = 'idem') {
  keyCounter += 1;
  return idempotencyKey(`${prefix}_${keyCounter}`);
}

export function key(name: string) {
  return idempotencyKey(name);
}
