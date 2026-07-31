/**
 * A small, self-contained test manifest.
 *
 * Deliberately NOT the seed corpus: the runtime's properties must hold for any well-formed
 * BrainManifest, and coupling these tests to another workstream's fixture would turn a
 * behavioural regression into a merge conflict.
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
  slotName,
  templateId,
  templateSlot,
  workspaceId,
} from '@/core/ids';
import type {
  ApprovedCopy,
  ArticleTemplate,
  AuthoritativeProvenance,
  BrainManifest,
  ConversationState,
  FactId,
  FactSnapshot,
  FactValue,
  KbArticle,
  Playbook,
  ProductSnapshot,
  RetrievalConfig,
  RevocationOverlay,
  RuntimeInput,
} from '@/core/types';

export const WS = workspaceId('ws_test');
const CREATED = iso('2026-01-01T00:00:00.000Z');

const PROVENANCE: AuthoritativeProvenance = {
  kind: 'merchant_attestation',
  attestedBy: actorId('actor_owner'),
  attestedAt: CREATED,
  note: 'test fixture',
};

// ═══════════════════════════ approved copy ═══════════════════════════

export const COPY_IDS = {
  returnsIntro: copyId('copy.returns.intro'),
  returnsOutro: copyId('copy.returns.outro'),
  shippingIntro: copyId('copy.shipping.intro'),
  shippingOutro: copyId('copy.shipping.outro'),
  feeIntro: copyId('copy.fee.intro'),
  feeOutro: copyId('copy.fee.outro'),
  warrantyIntro: copyId('copy.warranty.intro'),
  warrantyOutro: copyId('copy.warranty.outro'),
  promoIntro: copyId('copy.promo.intro'),
  sizeQuestion: copyId('copy.slot.size.question'),
  surfaceQuestion: copyId('copy.slot.surface.question'),
  colorQuestion: copyId('copy.slot.color.question'),
} as const;

export const COPY: ApprovedCopy[] = [
  { id: COPY_IDS.returnsIntro, text: 'You can return any unworn item within ' },
  { id: COPY_IDS.returnsOutro, text: ' of delivery for a full refund.' },
  { id: COPY_IDS.shippingIntro, text: 'We currently ship to ' },
  { id: COPY_IDS.shippingOutro, text: '.' },
  { id: COPY_IDS.feeIntro, text: 'Standard delivery costs ' },
  { id: COPY_IDS.feeOutro, text: ' per order.' },
  { id: COPY_IDS.warrantyIntro, text: 'Our manufacturer warranty lasts ' },
  { id: COPY_IDS.warrantyOutro, text: ' from the date of purchase.' },
  { id: COPY_IDS.promoIntro, text: 'I can apply a discount code to this order for you.' },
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
  { id: copyId('copy.product.stock_prefix'), text: ', units available: ' },
  { id: copyId('copy.product.sentence_end'), text: '.' },
];

// ═══════════════════════════ templates ═══════════════════════════

export const SLOTS = {
  window: templateSlot('window'),
  countries: templateSlot('countries'),
  fee: templateSlot('fee'),
  duration: templateSlot('duration'),
  discountPolicy: templateSlot('discountPolicy'),
} as const;

export const TEMPLATE_IDS = {
  returns: templateId('tpl.returns'),
  shipping: templateId('tpl.shipping'),
  fee: templateId('tpl.fee'),
  warranty: templateId('tpl.warranty'),
  promo: templateId('tpl.promo'),
} as const;

export const TEMPLATES: ArticleTemplate[] = [
  {
    id: TEMPLATE_IDS.returns,
    name: 'Returns window',
    topic: 'returns',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.returnsIntro },
      { kind: 'fact', slot: SLOTS.window },
      { kind: 'copy', copyId: COPY_IDS.returnsOutro },
    ],
    factSlots: [{ slot: SLOTS.window, accepts: ['window'] }],
    productSlots: [],
  },
  {
    id: TEMPLATE_IDS.shipping,
    name: 'International destinations',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.shippingIntro },
      { kind: 'fact', slot: SLOTS.countries },
      { kind: 'copy', copyId: COPY_IDS.shippingOutro },
    ],
    factSlots: [{ slot: SLOTS.countries, accepts: ['countries'] }],
    productSlots: [],
  },
  {
    id: TEMPLATE_IDS.fee,
    name: 'Delivery fee',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.feeIntro },
      { kind: 'fact', slot: SLOTS.fee },
      { kind: 'copy', copyId: COPY_IDS.feeOutro },
    ],
    factSlots: [{ slot: SLOTS.fee, accepts: ['fee'] }],
    productSlots: [],
  },
  {
    id: TEMPLATE_IDS.warranty,
    name: 'Warranty length',
    topic: 'warranty',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.warrantyIntro },
      { kind: 'fact', slot: SLOTS.duration },
      { kind: 'copy', copyId: COPY_IDS.warrantyOutro },
    ],
    factSlots: [{ slot: SLOTS.duration, accepts: ['duration'] }],
    productSlots: [],
  },
  {
    id: TEMPLATE_IDS.promo,
    name: 'Promotions',
    topic: 'promotions',
    // The copy makes a discount commitment, so the template renders the fact that backs it
    // immediately after — adjacency is what the grounding screen looks for.
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.promoIntro },
      { kind: 'fact', slot: SLOTS.discountPolicy },
    ],
    factSlots: [{ slot: SLOTS.discountPolicy, accepts: ['text'] }],
    productSlots: [],
  },
];

// ═══════════════════════════ facts ═══════════════════════════

export const FACT_KEYS = {
  returnsWindow: factKey('returns.window'),
  shippingInternational: factKey('shipping.international'),
  shippingFee: factKey('shipping.fee'),
  /** Deliberately never present in the manifest — drives the 'missing' abstention. */
  warrantyLength: factKey('warranty.length'),
  /** Deliberately absent — the discount guardrail therefore never authorizes. */
  discountAuthority: factKey('discount.authority'),
  discountPolicy: factKey('discount.policy'),
} as const;

export const FACT_IDS = {
  returnsWindow: factId('fact_returns_window'),
  shippingInternational: factId('fact_shipping_international'),
  shippingFee: factId('fact_shipping_fee'),
  discountPolicy: factId('fact_discount_policy'),
} as const;

function snapshot(id: FactId, key: string, revision: number, value: FactValue): FactSnapshot {
  return {
    factId: id,
    key: factKey(key),
    revision,
    value,
    valueHash: canonicalHash(value),
    provenance: PROVENANCE,
  };
}

export const FACTS: FactSnapshot[] = [
  snapshot(FACT_IDS.returnsWindow, 'returns.window', 3, { type: 'window', days: 30 }),
  snapshot(FACT_IDS.shippingInternational, 'shipping.international', 1, {
    type: 'countries',
    included: ['United States', 'Canada', 'the United Kingdom'],
    excluded: [],
  }),
  snapshot(FACT_IDS.shippingFee, 'shipping.fee', 2, {
    type: 'fee',
    amountCents: 1200,
    currency: 'USD',
    freeAboveCents: 7500,
  }),
  snapshot(FACT_IDS.discountPolicy, 'discount.policy', 1, {
    type: 'text',
    value: 'approved codes are applied at checkout',
  }),
];

// ═══════════════════════════ articles ═══════════════════════════

export const ARTICLE_IDS = {
  returns: articleId('art.returns'),
  shipping: articleId('art.shipping'),
  fee: articleId('art.fee'),
  warranty: articleId('art.warranty'),
  promo: articleId('art.promo'),
} as const;

function article(
  id: KbArticle['id'],
  title: string,
  topic: string,
  keywords: string[],
  tpl: KbArticle['templateId'],
  factBindings: KbArticle['factBindings']
): KbArticle {
  return { id, workspaceId: WS, title, topic, keywords, templateId: tpl, factBindings, createdAt: CREATED };
}

export const ARTICLES: KbArticle[] = [
  article(
    ARTICLE_IDS.returns,
    'Returns window and refunds',
    'returns',
    ['return', 'returns', 'refund', 'exchange', 'unworn'],
    TEMPLATE_IDS.returns,
    { [SLOTS.window]: FACT_KEYS.returnsWindow }
  ),
  article(
    ARTICLE_IDS.shipping,
    'International shipping destinations',
    'shipping',
    ['international', 'abroad', 'countries', 'destinations', 'overseas'],
    TEMPLATE_IDS.shipping,
    { [SLOTS.countries]: FACT_KEYS.shippingInternational }
  ),
  article(
    ARTICLE_IDS.fee,
    'Standard delivery fee',
    'shipping',
    ['fee', 'postage', 'charge', 'freight'],
    TEMPLATE_IDS.fee,
    { [SLOTS.fee]: FACT_KEYS.shippingFee }
  ),
  article(
    ARTICLE_IDS.warranty,
    'Manufacturer warranty length',
    'warranty',
    ['warranty', 'guarantee', 'defect', 'defects'],
    TEMPLATE_IDS.warranty,
    { [SLOTS.duration]: FACT_KEYS.warrantyLength }
  ),
  article(
    ARTICLE_IDS.promo,
    'Promotional codes',
    'promotions',
    ['promo', 'coupon', 'voucher', 'code'],
    TEMPLATE_IDS.promo,
    { [SLOTS.discountPolicy]: FACT_KEYS.discountPolicy }
  ),
];

// ═══════════════════════════ products ═══════════════════════════

export const PRODUCT_IDS = {
  trail11Black: productId('prod.trail.11.black'),
  trail11Blue: productId('prod.trail.11.blue'),
  trail10Black: productId('prod.trail.10.black'),
  road11Black: productId('prod.road.11.black'),
} as const;

function product(
  id: ProductSnapshot['id'],
  sku: string,
  title: string,
  attributes: Record<string, string>,
  stockQty: number,
  revision: number
): ProductSnapshot {
  const base = {
    id,
    sku,
    title,
    keywords: ['running', 'shoe', 'shoes', 'sneaker'],
    attributes,
    priceCents: 14000,
    currency: 'USD',
    stockQty,
    revision,
  };
  return { ...base, contentHash: canonicalHash(base) };
}

/**
 * Edit a product the way a compiler would: recompute `contentHash` over the new content.
 * Tests that change a price or a stock level MUST go through this, because a snapshot whose
 * hash no longer describes it is now rejected — which is the point of the integrity check.
 */
export function reviseProduct(
  base: ProductSnapshot,
  changes: Partial<Omit<ProductSnapshot, 'contentHash'>>
): ProductSnapshot {
  const { contentHash: _dropped, ...rest } = base;
  const next = { ...rest, ...changes };
  return { ...next, contentHash: canonicalHash(next) };
}

/** Change content WITHOUT re-signing it — the tamper the integrity check exists to catch. */
export function tamperProduct(
  base: ProductSnapshot,
  changes: Partial<Omit<ProductSnapshot, 'contentHash'>>
): ProductSnapshot {
  return { ...base, ...changes };
}

export const PRODUCTS: ProductSnapshot[] = [
  product(
    PRODUCT_IDS.trail11Black,
    'SUM-TR-11-BLK',
    'Summit Trail Runner',
    { size: '11', surface: 'trail', color: 'black' },
    0,
    2
  ),
  product(
    PRODUCT_IDS.trail11Blue,
    'SUM-TR-11-BLU',
    'Summit Trail Runner',
    { size: '11', surface: 'trail', color: 'blue' },
    4,
    2
  ),
  product(
    PRODUCT_IDS.trail10Black,
    'SUM-TR-10-BLK',
    'Summit Trail Runner',
    { size: '10', surface: 'trail', color: 'black' },
    6,
    2
  ),
  product(
    PRODUCT_IDS.road11Black,
    'SUM-RD-11-BLK',
    'Summit Road Runner',
    { size: '11', surface: 'road', color: 'black' },
    3,
    2
  ),
];

// ═══════════════════════════ playbook ═══════════════════════════

export const PLAYBOOK_ID = playbookId('pb.fit');
export const SLOT_NAMES = {
  size: slotName('size'),
  surface: slotName('surface'),
  color: slotName('color'),
} as const;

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
      cues: ['risky', 'commitment', 'what if they do not fit'],
      requiredFactKey: FACT_KEYS.returnsWindow,
    },
  ],
  requireSlotsBeforeRecommend: [SLOT_NAMES.size, SLOT_NAMES.surface],
  escalationTriggers: [
    {
      id: 'esc.human',
      cues: ['human', 'agent', 'representative', 'manager'],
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
      {
        kind: 'forbid_discount_authority',
        terms: ['discount', 'discount code', 'promo code'],
        authorizedByFactKey: FACT_KEYS.discountAuthority,
      },
      { kind: 'require_citation_for_policy_topics', topics: ['returns', 'shipping'] },
      { kind: 'escalate_on_trigger', triggerId: 'esc.human' },
    ],
    retrieval: RETRIEVAL,
    engine: ENGINE,
    ...overrides,
  };
}

export function emptyOverlay(revoked: FactId[] = []): RevocationOverlay {
  return { generation: 1, revokedFactIds: revoked, updatedAt: CREATED };
}

export function initialState(overrides: Partial<ConversationState> = {}): ConversationState {
  return {
    activePlaybookId: null,
    slots: {},
    turnNumber: 0,
    handledObjections: [],
    ...overrides,
  };
}

export function makeInput(
  shopperMessage: string,
  overrides: Partial<RuntimeInput> = {}
): RuntimeInput {
  return {
    manifest: makeManifest(),
    overlay: emptyOverlay(),
    stateBefore: initialState(),
    shopperMessage,
    history: [],
    ...overrides,
  };
}
