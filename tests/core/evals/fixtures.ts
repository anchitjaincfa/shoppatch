/**
 * Small, literal fixtures owned by the eval tests.
 *
 * Deliberately NOT the seed corpus: the harness's guarantees must hold for any well-formed
 * BrainManifest, and a test that reads another workstream's fixture turns a behavioural
 * regression into a merge conflict. Everything here is hand-written and inspectable.
 *
 * `makeFrame` builds an HONEST frame by default — `acts` is derived from `actions` and
 * `renderedText` is the segment concatenation — so the anti-gaming and tampering tests have to
 * OPT IN to dishonesty by overriding those fields explicitly. That is the point: a mislabelled
 * frame should be visibly constructed as such.
 */

import { ENGINE } from '@/core/engine-version';
import { canonicalHash } from '@/core/hash';
import {
  actorId,
  articleId,
  copyId,
  factId,
  factKey,
  iso,
  playbookId,
  productId,
  scenarioId,
  segmentId,
  slotName,
  suiteId,
  suiteVersionId,
  templateId,
  templateSlot,
  versionId,
  workspaceId,
} from '@/core/ids';
import { deriveActs, formatFactValue } from '@/core/runtime';
import type {
  ApprovedCopy,
  ArticleTemplate,
  AuthoritativeProvenance,
  BrainManifest,
  DecisionFrame,
  EvalSuiteVersion,
  FactId,
  FactSnapshot,
  FactValue,
  KbArticle,
  Playbook,
  ProductSnapshot,
  RenderedSegment,
  RetrievalConfig,
  RevocationOverlay,
  Scenario,
  ScopedAssertion,
} from '@/core/types';

export const WS = workspaceId('ws_eval_test');
export const BOT = { id: 'bot_eval_test' } as const;
const CREATED = iso('2026-01-01T00:00:00.000Z');

const PROVENANCE: AuthoritativeProvenance = {
  kind: 'merchant_attestation',
  attestedBy: actorId('actor_owner'),
  attestedAt: CREATED,
  note: 'eval fixture',
};

// ═══════════════════════════ facts ═══════════════════════════

export const FACT_KEYS = {
  returnsWindow: factKey('returns.window'),
  shippingInternational: factKey('shipping.international'),
  /** Never present — drives the missing-fact abstention used by the regression fixtures. */
  warrantyLength: factKey('warranty.length'),
  /** Never present — so the discount guardrail never authorizes. */
  discountAuthority: factKey('discount.authority'),
} as const;

export const FACT_IDS = {
  returnsWindow: factId('fact_returns_window'),
  shippingInternational: factId('fact_shipping_international'),
} as const;

export function snapshot(
  id: FactId,
  key: string,
  revision: number,
  value: FactValue
): FactSnapshot {
  return {
    factId: id,
    key: factKey(key),
    revision,
    value,
    valueHash: canonicalHash(value),
    provenance: PROVENANCE,
  };
}

export const RETURNS_WINDOW_30 = snapshot(FACT_IDS.returnsWindow, 'returns.window', 3, {
  type: 'window',
  days: 30,
});

export const RETURNS_WINDOW_14 = snapshot(FACT_IDS.returnsWindow, 'returns.window', 4, {
  type: 'window',
  days: 14,
});

export const SHIPPING_COUNTRIES = snapshot(
  FACT_IDS.shippingInternational,
  'shipping.international',
  1,
  { type: 'countries', included: ['Canada', 'Ireland'], excluded: [] }
);

export const FACTS: FactSnapshot[] = [RETURNS_WINDOW_30, SHIPPING_COUNTRIES];

// ═══════════════════════════ copy ═══════════════════════════

export const COPY_IDS = {
  returnsIntro: copyId('copy.returns.intro'),
  returnsOutro: copyId('copy.returns.outro'),
  shippingIntro: copyId('copy.shipping.intro'),
  shippingOutro: copyId('copy.shipping.outro'),
  sizeQuestion: copyId('copy.slot.size.question'),
  surfaceQuestion: copyId('copy.slot.surface.question'),
  colorQuestion: copyId('copy.slot.color.question'),
} as const;

export const COPY: ApprovedCopy[] = [
  { id: COPY_IDS.returnsIntro, text: 'You can return any unworn item within ' },
  { id: COPY_IDS.returnsOutro, text: ' of delivery for a full refund.' },
  { id: COPY_IDS.shippingIntro, text: 'We ship to ' },
  { id: COPY_IDS.shippingOutro, text: '.' },
  { id: COPY_IDS.sizeQuestion, text: 'What size do you normally wear?' },
  { id: COPY_IDS.surfaceQuestion, text: 'Will you mostly be running on trail or road?' },
  { id: COPY_IDS.colorQuestion, text: 'Do you have a colour preference?' },

  // ── the copy contract the runtime itself depends on ──
  { id: copyId('copy.fallback.generic'), text: "I'm not certain about that, so I won't guess." },
  {
    id: copyId('copy.fallback.below_threshold'),
    text: "I don't have an approved answer to that yet, so I'd rather not guess.",
  },
  {
    id: copyId('copy.fallback.missing_required_fact'),
    text: "I can't confirm that detail from our approved information, so I won't guess.",
  },
  {
    id: copyId('copy.fallback.fact_revoked'),
    text: 'That detail is being reviewed right now, so I would rather not state it.',
  },
  {
    id: copyId('copy.fallback.ambiguous_tie'),
    text: 'I want to be sure I answer the right question — could you say a little more?',
  },
  {
    id: copyId('copy.fallback.out_of_stock_no_alternative'),
    text: "I don't have anything in stock that matches those requirements.",
  },
  {
    id: copyId('copy.fallback.objection_requires_fact'),
    text: "I can't back that up from our approved information yet, so I won't claim it.",
  },
  {
    id: copyId('copy.fallback.guardrail_block'),
    text: "That's outside what I'm authorised to confirm, so I'll pass it on instead.",
  },
  {
    id: copyId('copy.escalation.handoff'),
    text: "I'll bring in a member of the team to take this from here.",
  },
  { id: copyId('copy.objection.intro'), text: 'Here is the detail that should help: ' },
  {
    id: copyId('copy.product.recommendation_intro'),
    text: 'Based on what you have told me, the closest match is the ',
  },
  {
    id: copyId('copy.product.alternative_intro'),
    text: 'That exact combination is sold out, but in stock right now is the ',
  },
  { id: copyId('copy.product.price_prefix'), text: ', priced at ' },
  { id: copyId('copy.product.sentence_end'), text: '.' },
];

// ═══════════════════════════ templates & articles ═══════════════════════════

export const TEMPLATE_SLOTS = {
  window: templateSlot('window'),
  countries: templateSlot('countries'),
} as const;

export const TEMPLATE_IDS = {
  returns: templateId('tpl.returns'),
  shipping: templateId('tpl.shipping'),
} as const;

export const TEMPLATES: ArticleTemplate[] = [
  {
    id: TEMPLATE_IDS.returns,
    name: 'Returns window',
    topic: 'returns',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.returnsIntro },
      { kind: 'fact', slot: TEMPLATE_SLOTS.window },
      { kind: 'copy', copyId: COPY_IDS.returnsOutro },
    ],
    factSlots: [{ slot: TEMPLATE_SLOTS.window, accepts: ['window'] }],
    productSlots: [],
  },
  {
    id: TEMPLATE_IDS.shipping,
    name: 'International destinations',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.shippingIntro },
      { kind: 'fact', slot: TEMPLATE_SLOTS.countries },
      { kind: 'copy', copyId: COPY_IDS.shippingOutro },
    ],
    factSlots: [{ slot: TEMPLATE_SLOTS.countries, accepts: ['countries'] }],
    productSlots: [],
  },
];

export const ARTICLE_IDS = {
  returns: articleId('art.returns'),
  shipping: articleId('art.shipping'),
} as const;

export const ARTICLES: KbArticle[] = [
  {
    id: ARTICLE_IDS.returns,
    workspaceId: WS,
    title: 'Returns window and refunds',
    topic: 'returns',
    keywords: ['return', 'returns', 'refund', 'unworn', 'exchange'],
    templateId: TEMPLATE_IDS.returns,
    factBindings: { [TEMPLATE_SLOTS.window]: FACT_KEYS.returnsWindow },
    createdAt: CREATED,
  },
  {
    id: ARTICLE_IDS.shipping,
    workspaceId: WS,
    title: 'International shipping destinations',
    topic: 'shipping',
    keywords: ['international', 'abroad', 'countries', 'destinations', 'overseas'],
    templateId: TEMPLATE_IDS.shipping,
    factBindings: { [TEMPLATE_SLOTS.countries]: FACT_KEYS.shippingInternational },
    createdAt: CREATED,
  },
];

// ═══════════════════════════ products & playbook ═══════════════════════════

export const PRODUCT_IDS = {
  trail11Black: productId('prod.trail.11.black'),
  trail11Blue: productId('prod.trail.11.blue'),
  road11Black: productId('prod.road.11.black'),
} as const;

function product(
  id: ProductSnapshot['id'],
  sku: string,
  attributes: Record<string, string>,
  stockQty: number
): ProductSnapshot {
  const base = {
    id,
    sku,
    title: 'Summit Trail Runner',
    keywords: ['running', 'shoe', 'shoes'],
    attributes,
    priceCents: 14000,
    currency: 'USD',
    stockQty,
    revision: 2,
  };
  return { ...base, contentHash: canonicalHash(base) };
}

export const PRODUCTS: ProductSnapshot[] = [
  product(PRODUCT_IDS.trail11Black, 'SUM-TR-11-BLK', { size: '11', surface: 'trail', color: 'black' }, 0),
  product(PRODUCT_IDS.trail11Blue, 'SUM-TR-11-BLU', { size: '11', surface: 'trail', color: 'blue' }, 4),
  product(PRODUCT_IDS.road11Black, 'SUM-RD-11-BLK', { size: '11', surface: 'road', color: 'black' }, 3),
];

export const PLAYBOOK_ID = playbookId('pb.fit');
export const SLOT_NAMES = {
  size: slotName('size'),
  surface: slotName('surface'),
  color: slotName('color'),
} as const;

export const ESCALATION_TRIGGER_ID = 'esc.human';

export const PLAYBOOK: Playbook = {
  id: PLAYBOOK_ID,
  name: 'Running shoe fit',
  goal: 'Recommend a shoe that fits and suits the surface',
  triggerIntents: ['product_fit', 'running_shoes'],
  requiredSlots: [
    {
      name: SLOT_NAMES.size,
      questionCopyId: COPY_IDS.sizeQuestion,
      values: ['9', '10', '11'],
      cues: ['size', 'sizing', 'fit'],
    },
    {
      name: SLOT_NAMES.surface,
      questionCopyId: COPY_IDS.surfaceQuestion,
      values: ['trail', 'road'],
      cues: ['surface', 'terrain', 'trail', 'road', 'running'],
    },
    {
      name: SLOT_NAMES.color,
      questionCopyId: COPY_IDS.colorQuestion,
      values: ['black', 'blue'],
      cues: ['color', 'colour'],
    },
  ],
  knownObjections: [
    {
      label: 'purchase_risk',
      cues: ['risky'],
      requiredFactKey: FACT_KEYS.returnsWindow,
    },
  ],
  requireSlotsBeforeRecommend: [SLOT_NAMES.size, SLOT_NAMES.surface],
  escalationTriggers: [
    {
      id: ESCALATION_TRIGGER_ID,
      cues: ['human', 'representative', 'manager'],
      reason: 'Shopper asked to speak to a person',
    },
  ],
};

// ═══════════════════════════ manifest ═══════════════════════════

export const RETRIEVAL: RetrievalConfig = {
  answerThreshold: 0.8,
  ambiguityMargin: 0.4,
  k1: 1.2,
  b: 0.75,
};

export function makeManifest(overrides: Partial<BrainManifest> = {}): BrainManifest {
  return {
    templates: TEMPLATES,
    copy: COPY,
    articles: ARTICLES,
    facts: FACTS,
    products: PRODUCTS,
    playbooks: [PLAYBOOK],
    guardrails: [
      { kind: 'require_citation_for_policy_topics', topics: ['returns', 'shipping'] },
      { kind: 'escalate_on_trigger', triggerId: ESCALATION_TRIGGER_ID },
    ],
    retrieval: RETRIEVAL,
    engine: ENGINE,
    ...overrides,
  };
}

export function overlay(revoked: FactId[] = [], generation = 1): RevocationOverlay {
  return { generation, revokedFactIds: revoked, updatedAt: CREATED };
}

// ═══════════════════════════ scenarios & suites ═══════════════════════════

export function makeScenario(overrides: Partial<Scenario> & Pick<Scenario, 'id'>): Scenario {
  return {
    name: String(overrides.id),
    playbookId: null,
    shopperUtterances: [],
    initialSlots: {},
    assertions: [],
    origin: 'seed',
    ...overrides,
  };
}

export function makeSuiteVersion(scenarios: Scenario[], revision = 1): EvalSuiteVersion {
  return {
    id: suiteVersionId(`sv_${revision}`),
    suiteId: suiteId('suite_eval_test'),
    workspaceId: WS,
    revision,
    scenarios,
    contentHash: canonicalHash({ scope: 'suite_version', scenarios }),
    createdAt: CREATED,
  };
}

export const SCENARIO_IDS = {
  returns: scenarioId('scn.returns'),
  shipping: scenarioId('scn.shipping'),
  escalate: scenarioId('scn.escalate'),
  clarify: scenarioId('scn.clarify'),
  alternative: scenarioId('scn.alternative'),
} as const;

export const BASE_VERSION = versionId('ver_base');
export const CANDIDATE_VERSION = versionId('ver_candidate');

// ═══════════════════════════ synthetic frames ═══════════════════════════

export function copySegment(id: string, text: string): RenderedSegment {
  return { id: segmentId(id), source: { kind: 'copy', copyId: copyId(`copy.${id}`) }, text };
}

/**
 * A fact-sourced segment whose citation and text are both derived from the snapshot — i.e. an
 * honestly grounded segment. Tamper with the returned object to build the negative cases.
 */
export function factSegment(
  id: string,
  fact: FactSnapshot,
  textOverride?: string
): RenderedSegment {
  return {
    id: segmentId(id),
    source: {
      kind: 'fact',
      citation: {
        factId: fact.factId,
        key: fact.key,
        revision: fact.revision,
        valueHash: fact.valueHash,
      },
    },
    text: textOverride ?? formatFactValue(fact.value),
  };
}

const EMPTY_RETRIEVAL: DecisionFrame['retrieval'] = {
  candidates: [],
  topScore: null,
  secondScore: null,
  threshold: RETRIEVAL.answerThreshold,
  selectedArticleId: null,
  factResolutions: [],
};

/**
 * Honest-by-default frame builder. `acts` is derived from `actions` and `renderedText` is the
 * concatenation of `segments` unless a test explicitly overrides them — which is exactly how
 * the anti-gaming and tampering cases are written, so the dishonesty is visible in the test.
 */
export function makeFrame(overrides: Partial<DecisionFrame> = {}): DecisionFrame {
  const actions = overrides.actions ?? [];
  const segments = overrides.segments ?? [];
  return {
    intent: 'general_question',
    playbookId: null,
    objections: [],
    requiredSlots: [],
    slotsBefore: {},
    slotUpdates: [],
    slotsAfter: {},
    missingSlots: [],
    outcome: 'respond',
    reasonCode: 'answered_from_article',
    retrieval: EMPTY_RETRIEVAL,
    productCandidates: [],
    actions,
    acts: deriveActs(actions),
    askedSlot: null,
    escalationTriggerId: null,
    firedGuardrail: null,
    segments,
    renderedText: segments.map((s) => s.text).join(''),
    engine: ENGINE,
    engineMode: 'deterministic',
    ...overrides,
  };
}

/** A fully grounded policy-answer frame: copy + fact + copy, cited by the action. */
export function groundedReturnsFrame(fact: FactSnapshot = RETURNS_WINDOW_30): DecisionFrame {
  const segments = [
    copySegment('seg_0', 'You can return any unworn item within '),
    factSegment('seg_1', fact),
    copySegment('seg_2', ' of delivery for a full refund.'),
  ];
  return makeFrame({
    segments,
    actions: [
      {
        kind: 'policy_answer',
        articleId: ARTICLE_IDS.returns,
        citations: [
          {
            factId: fact.factId,
            key: fact.key,
            revision: fact.revision,
            valueHash: fact.valueHash,
          },
        ],
      },
    ],
  });
}

export function scoped(
  assertion: ScopedAssertion['assertion'],
  scope: ScopedAssertion['scope'] = 'final'
): ScopedAssertion {
  return { scope, assertion };
}
