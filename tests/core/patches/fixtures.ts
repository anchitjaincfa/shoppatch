/**
 * Literal fixtures for the patch compiler tests.
 *
 * Deliberately NOT imported from src/core/seed: these tests must fail when the patch
 * compiler changes, not when the demo corpus does. Everything here is written out by hand.
 */

import { canonicalHash } from '@/core/hash';
import { productContentHash } from '@/store/semantics';
import {
  actorId,
  articleId,
  botId,
  clusterId,
  conversationId,
  copyId,
  factId,
  factKey,
  gapId,
  iso,
  patchId,
  productId,
  scenarioId,
  suiteVersionId,
  templateId,
  templateSlot,
  versionId,
  workspaceId,
  botRunId,
  evalRunId,
  analysisRunId,
  sourceId,
  contentHash,
} from '@/core/ids';
import type {
  Actor,
  ApprovedCopy,
  ArticleTemplate,
  BrainManifest,
  BrainVersion,
  Deployment,
  EngineVersions,
  EvalRun,
  FactSnapshot,
  FactValue,
  GapCluster,
  GapEvent,
  Iso8601,
  KbArticle,
  Patch,
  PatchApproval,
  PolicyFact,
  ProductSnapshot,
  RetrievalConfig,
  RevocationOverlay,
  TemplateSlot,
  FactKey,
  AuthoritativeProvenance,
} from '@/core/types';

export const WS = workspaceId('ws_test');
export const BOT = botId('bot_test');
export const ACTOR: Actor = {
  id: actorId('act_merchant'),
  displayName: 'Merchant Admin',
  role: 'client_admin',
};

export const AT = iso('2026-01-01T00:00:00.000Z');
export const FIXED_MS = Date.parse(AT);
export const fixedClock = () => FIXED_MS;

export const ENGINE: EngineVersions = {
  retriever: 'bm25-1.0.0',
  renderer: 'segments-1.0.0',
  slotExtractor: 'cue-1.0.0',
  guardrails: 'guardrails-1.0.0',
  assertions: 'assert-1.0.0',
};

export const RETRIEVAL: RetrievalConfig = {
  answerThreshold: 0.35,
  ambiguityMargin: 0.1,
  k1: 1.2,
  b: 0.75,
};

// ── ids ──
export const TPL_INTL = templateId('tpl.shipping_international');
export const TPL_RETURNS = templateId('tpl.returns_window');
export const TPL_RECOMMEND = templateId('tpl.product_recommendation');

export const SLOT_REGIONS = templateSlot('regions');
export const SLOT_FEE = templateSlot('fee');
export const SLOT_WINDOW = templateSlot('window');
export const SLOT_PICK = templateSlot('pick');

export const KEY_INTL_REGIONS = factKey('shipping.international.regions');
export const KEY_INTL_FEE = factKey('shipping.international.fee');
export const KEY_RETURNS_WINDOW = factKey('returns.window');

export const BASE_VERSION_ID = versionId('ver_base');
export const CLUSTER_ID = clusterId('cls_intl_shipping');

// ── code-owned reviewed copy ──
export const COPY: ApprovedCopy[] = [
  { id: copyId('copy.intl.intro'), text: 'We ship internationally to ' },
  { id: copyId('copy.intl.fee'), text: '. International shipping costs ' },
  { id: copyId('copy.returns.intro'), text: 'You can return an unworn item within ' },
];

// ── reviewed templates ──
export const TEMPLATES: ArticleTemplate[] = [
  {
    id: TPL_INTL,
    name: 'International shipping policy',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: copyId('copy.intl.intro') },
      { kind: 'fact', slot: SLOT_REGIONS },
      { kind: 'copy', copyId: copyId('copy.intl.fee') },
      { kind: 'fact', slot: SLOT_FEE },
    ],
    factSlots: [
      { slot: SLOT_REGIONS, accepts: ['countries'] },
      { slot: SLOT_FEE, accepts: ['fee'] },
    ],
    productSlots: [],
  },
  {
    id: TPL_RETURNS,
    name: 'Returns window policy',
    topic: 'returns',
    nodes: [
      { kind: 'copy', copyId: copyId('copy.returns.intro') },
      { kind: 'fact', slot: SLOT_WINDOW },
    ],
    factSlots: [{ slot: SLOT_WINDOW, accepts: ['window', 'duration'] }],
    productSlots: [],
  },
  {
    id: TPL_RECOMMEND,
    name: 'Product recommendation',
    topic: 'recommendation',
    nodes: [{ kind: 'product', slot: SLOT_PICK, field: 'title' }],
    factSlots: [],
    productSlots: [SLOT_PICK],
  },
];

// ── facts ──
export const RETURNS_WINDOW_VALUE: FactValue = { type: 'window', days: 30 };
export const INTL_REGIONS_VALUE: FactValue = {
  type: 'countries',
  included: ['CA', 'GB'],
  excluded: ['RU'],
};
export const INTL_FEE_VALUE: FactValue = {
  type: 'fee',
  amountCents: 1800,
  currency: 'USD',
  freeAboveCents: 15000,
};

export const DOC_PROVENANCE: AuthoritativeProvenance = {
  kind: 'approved_document',
  sourceId: sourceId('src_policy_pdf'),
  documentRef: 'shipping-policy-2026.pdf',
};

export function approvedFact(
  id: string,
  key: FactKey,
  revision: number,
  value: FactValue,
  overrides: Partial<PolicyFact> = {}
): PolicyFact {
  return {
    status: 'approved',
    id: factId(id),
    workspaceId: WS,
    key,
    revision,
    value,
    provenance: {
      kind: 'merchant_attestation',
      attestedBy: ACTOR.id,
      attestedAt: AT,
      note: 'from the merchant policy page',
    },
    valueHash: canonicalHash(value),
    effectiveFrom: iso('2025-01-01T00:00:00.000Z'),
    effectiveTo: null,
    createdAt: iso('2025-01-01T00:00:00.000Z'),
    createdBy: ACTOR.id,
    ...overrides,
  } as PolicyFact;
}

export const FACT_RETURNS_WINDOW = approvedFact(
  'fct_returns_window',
  KEY_RETURNS_WINDOW,
  1,
  RETURNS_WINDOW_VALUE
);
export const FACT_INTL_REGIONS = approvedFact(
  'fct_intl_regions',
  KEY_INTL_REGIONS,
  1,
  INTL_REGIONS_VALUE
);
export const FACT_INTL_FEE = approvedFact('fct_intl_fee', KEY_INTL_FEE, 1, INTL_FEE_VALUE);

export function snapshotOf(fact: PolicyFact): FactSnapshot {
  return {
    factId: fact.id,
    key: fact.key,
    revision: fact.revision,
    value: fact.value,
    valueHash: fact.valueHash,
    provenance: fact.provenance as AuthoritativeProvenance,
  };
}

// ── products ──
/**
 * contentHash must be computed over the whole snapshot, per the scope named in types.ts.
 * Hashing only {sku, revision} — as this fixture originally did — would let price, stock or
 * title change without the hash noticing, which is precisely the drift the check exists to
 * catch. Built through the store's helper so the fixture cannot disagree with production.
 */
function product(spec: Omit<ProductSnapshot, 'contentHash'>): ProductSnapshot {
  return { ...spec, contentHash: productContentHash(spec as ProductSnapshot) };
}

export const PRODUCTS: ProductSnapshot[] = [
  product({
    id: productId('prd_trail_10'),
    sku: 'TR-10',
    title: 'Trailhead Runner 10',
    keywords: ['trail', 'running', 'shoe'],
    attributes: { size: '10', surface: 'trail', support: 'neutral' },
    priceCents: 12900,
    currency: 'USD',
    stockQty: 12,
    revision: 1,
  }),
];

// ── base manifest / version ──
export const RETURNS_ARTICLE: KbArticle = {
  id: articleId('art_returns_window'),
  workspaceId: WS,
  title: 'Returns window',
  topic: 'returns',
  keywords: ['return', 'refund', 'window'],
  templateId: TPL_RETURNS,
  factBindings: { [SLOT_WINDOW]: KEY_RETURNS_WINDOW } as Record<TemplateSlot, FactKey>,
  createdAt: iso('2025-01-01T00:00:00.000Z'),
};

export function baseManifest(): BrainManifest {
  return {
    templates: structuredClone(TEMPLATES),
    copy: structuredClone(COPY),
    articles: [structuredClone(RETURNS_ARTICLE)],
    facts: [snapshotOf(FACT_RETURNS_WINDOW)],
    products: structuredClone(PRODUCTS),
    playbooks: [],
    guardrails: [],
    retrieval: { ...RETRIEVAL },
    engine: { ...ENGINE },
  };
}

export function baseVersion(): BrainVersion {
  const manifest = baseManifest();
  return {
    id: BASE_VERSION_ID,
    workspaceId: WS,
    botId: BOT,
    parentVersionId: null,
    label: 'seed',
    manifest,
    manifestHash: canonicalHash(manifest),
    compiledFromPatch: null,
    note: 'bootstrap',
    createdAt: iso('2025-01-01T00:00:00.000Z'),
    createdBy: ACTOR.id,
  };
}

/** The workspace fact table a compile is resolved against. */
export function factTable(): PolicyFact[] {
  return [FACT_RETURNS_WINDOW, FACT_INTL_REGIONS, FACT_INTL_FEE].map((f) => structuredClone(f));
}

export const EMPTY_OVERLAY: RevocationOverlay = {
  generation: 0,
  revokedFactIds: [],
  updatedAt: AT,
};

// ── gaps & cluster ──
export const GAPS: GapEvent[] = [
  {
    id: gapId('gap_1'),
    workspaceId: WS,
    botId: BOT,
    conversationId: conversationId('cnv_1'),
    botRunId: botRunId('run_1'),
    versionId: BASE_VERSION_ID,
    // NOTE: this shopper message contains an ANSWER-SHAPED claim on purpose. Nothing in the
    // patch module may ever turn it into a FactValue.
    question: 'Do you ship to Canada? I heard international shipping is $18 flat.',
    reasonCode: 'below_threshold',
    topScore: 0.1,
    threshold: 0.35,
    createdAt: iso('2025-06-01T10:00:00.000Z'),
  },
  {
    id: gapId('gap_2'),
    workspaceId: WS,
    botId: BOT,
    conversationId: conversationId('cnv_2'),
    botRunId: botRunId('run_2'),
    versionId: BASE_VERSION_ID,
    question: 'Can you deliver internationally to the UK?',
    reasonCode: 'missing_required_fact',
    topScore: null,
    threshold: 0.35,
    createdAt: iso('2025-06-02T10:00:00.000Z'),
  },
  {
    id: gapId('gap_other'),
    workspaceId: WS,
    botId: BOT,
    conversationId: conversationId('cnv_3'),
    botRunId: botRunId('run_3'),
    versionId: BASE_VERSION_ID,
    question: 'How long is the warranty?',
    reasonCode: 'below_threshold',
    topScore: 0.2,
    threshold: 0.35,
    createdAt: iso('2025-06-03T10:00:00.000Z'),
  },
];

export const CLUSTER: GapCluster = {
  id: CLUSTER_ID,
  workspaceId: WS,
  analysisRunId: analysisRunId('anl_1'),
  label: 'international shipping',
  topTerms: ['shipping', 'international', 'canada', 'delivery'],
  memberGapIds: [gapId('gap_1'), gapId('gap_2')],
  exemplarQuestions: [
    'Do you ship to Canada? I heard international shipping is $18 flat.',
    'Can you deliver internationally to the UK?',
  ],
  suggestedFactKeys: [KEY_INTL_REGIONS, KEY_INTL_FEE],
  status: 'open',
};

// ── deployment / eval / approval ──
export function deployment(overrides: Partial<Deployment> = {}): Deployment {
  return {
    workspaceId: WS,
    botId: BOT,
    environment: 'production',
    primaryVersionId: BASE_VERSION_ID,
    posture: { state: 'stable' },
    generation: 3,
    updatedAt: AT,
    updatedBy: ACTOR.id,
    ...overrides,
  };
}

export function evalRun(args: {
  candidateVersionId: string;
  candidateManifestHash: string;
  patch: Patch;
  regressed?: string[];
}): EvalRun {
  const summary: EvalRun['summary'] = {
    totalScenarios: 2,
    basePassCount: 1,
    candidatePassCount: 2,
    fixedScenarioIds: [scenarioId('scn_intl')],
    regressedScenarioIds: (args.regressed ?? []).map((s) => scenarioId(s)),
    unchangedPassScenarioIds: [scenarioId('scn_returns')],
    unchangedFailScenarioIds: [],
  };
  return {
    id: evalRunId('evr_1'),
    workspaceId: WS,
    botId: BOT,
    patchId: args.patch.id,
    patchRevision: args.patch.revision,
    base: {
      versionId: BASE_VERSION_ID,
      manifestHash: canonicalHash(baseManifest()),
      overlayGeneration: 0,
    },
    candidate: {
      versionId: versionId(args.candidateVersionId),
      manifestHash: contentHash(args.candidateManifestHash),
      overlayGeneration: 0,
    },
    suiteVersionId: suiteVersionId('svr_1'),
    suiteContentHash: canonicalHash({ suite: 'svr_1' }),
    engine: { ...ENGINE },
    results: [],
    summary,
    summaryHash: canonicalHash(summary),
    createdAt: AT,
  };
}

export function approval(args: {
  patch: Patch;
  candidateVersionId: string;
  candidateManifestHash: string;
  run: EvalRun;
  overrides?: Partial<PatchApproval>;
}): PatchApproval {
  return {
    id: 'apr_1',
    workspaceId: WS,
    patchId: args.patch.id,
    patchRevision: args.patch.revision,
    behaviorHash: args.patch.behaviorHash,
    candidateVersionId: versionId(args.candidateVersionId),
    candidateManifestHash: contentHash(args.candidateManifestHash),
    evalRunId: args.run.id,
    evalSummaryHash: args.run.summaryHash,
    decision: 'approved',
    actor: ACTOR.id,
    comment: 'looks right',
    createdAt: AT,
    ...args.overrides,
  };
}

export const PATCH_ID = patchId('pat_1');
export type { Iso8601 };
