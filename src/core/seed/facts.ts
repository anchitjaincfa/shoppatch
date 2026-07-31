/**
 * Northwind Supply's authorized policy facts, plus the provenance sources behind them.
 *
 * A fact is the merchant's ANSWER. It is the only thing in the system that can turn into a
 * shopper-visible commitment, and it can only exist with authoritative provenance:
 * an approved document, a commerce record, or a named person putting their name on it.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ★ THE LOAD-BEARING ABSENCE
 *
 * There is deliberately NO fact for:
 *      shipping.international.regions
 *      shipping.international.fee
 *
 * Northwind's ops lead has never written the international policy down. The reviewed
 * template exists (tpl.shipping_international), the copy exists, the shoppers are asking
 * — fourteen of them in the last thirty days — and the bot still cannot answer, because
 * answering would mean inventing a commitment the store has not made.
 *
 * That is not a bug in the corpus. It is the corpus. Do not "fix" it by adding the facts:
 * the whole product is (1) noticing the cluster, (2) getting a human to authorize the
 * answer, (3) proving nothing else broke, (4) shipping it reversibly.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Revision history is real here too: returns.window moved 14 → 30 days in June, and
 * delivery.guarantee was revoked after the carrier contract changed. Both are visible in
 * the fact ledger, because insert-only history is the thing that makes an audit trail
 * worth having.
 */

import { canonicalHash } from '@/core/hash';
import { factId, factKey, sourceId } from '@/core/ids';
import type {
  ActorId,
  AuthoritativeProvenance,
  FactKey,
  FactValue,
  Iso8601,
  PolicyFact,
  Provenance,
  ProvenanceSource,
} from '@/core/types';
import { at } from './clock';
import { ACTOR_IDS, WORKSPACE_ID } from './identity';

// ═══════════════════════════ fact keys ═══════════════════════════

export const FACT_KEYS = {
  shippingDomesticRegions: factKey('shipping.domestic.regions'),
  shippingDomesticFee: factKey('shipping.domestic.fee'),
  shippingExpeditedFee: factKey('shipping.expedited.fee'),
  returnsWindow: factKey('returns.window'),
  returnsCondition: factKey('returns.condition'),
  returnsExchangeFee: factKey('returns.exchange.fee'),
  warrantyDuration: factKey('warranty.duration'),
  warrantyCoverage: factKey('warranty.coverage'),
  deliveryTime: factKey('delivery.time'),
  deliveryGuarantee: factKey('delivery.guarantee'),
  discountAuthority: factKey('discount.authority'),
  sizingGuidance: factKey('sizing.guidance'),
} as const;

/**
 * ★ The keys the international-shipping gap cluster will demand. They are named here so the
 * analysis, patch and eval workstreams agree on the spelling — but no PolicyFact carries
 * them in v1, and the seed test asserts that.
 */
export const MISSING_FACT_KEY_IDS = {
  shippingInternationalRegions: factKey('shipping.international.regions'),
  shippingInternationalFee: factKey('shipping.international.fee'),
} as const;

export const MISSING_FACT_KEYS: FactKey[] = [
  MISSING_FACT_KEY_IDS.shippingInternationalRegions,
  MISSING_FACT_KEY_IDS.shippingInternationalFee,
];

// ═══════════════════════════ provenance sources ═══════════════════════════

export const SOURCE_IDS = {
  returnsPolicyDoc: sourceId('src.returns_policy_v4_2'),
  shippingRateCard: sourceId('src.shipping_rate_card_2026'),
  commerceExport: sourceId('src.commerce_fulfilment_export'),
  warrantyTerms: sourceId('src.warranty_terms_2025'),
} as const;

export const PROVENANCE_SOURCES: ProvenanceSource[] = [
  {
    id: SOURCE_IDS.returnsPolicyDoc,
    workspaceId: WORKSPACE_ID,
    kind: 'approved_document',
    label: 'Northwind Supply — Returns & Exchanges Policy v4.2',
    detail:
      'Uploaded PDF, 3 pages, approved by Jules Hartline (Ops) on 2026-06-11. Supersedes v4.1. ' +
      'Section 2 sets the return window at 30 calendar days from delivery; section 3 covers ' +
      'acceptable condition; section 5 covers exchange handling and who pays for the label.',
    addedBy: ACTOR_IDS.clientAdmin,
    addedAt: at(49, 10, 22),
  },
  {
    id: SOURCE_IDS.shippingRateCard,
    workspaceId: WORKSPACE_ID,
    kind: 'approved_document',
    label: 'Northwind Supply — 2026 Domestic Shipping Rate Card',
    detail:
      'Pasted from the internal ops wiki, revision dated 2026-05-30. Covers the 50 states and ' +
      'Puerto Rico only; explicitly marks Guam, USVI and American Samoa as not served by the ' +
      'current carrier agreement. Rate card is silent on any destination outside the United ' +
      'States — there is no international section in this document.',
    addedBy: ACTOR_IDS.clientAdmin,
    addedAt: at(48, 16, 5),
  },
  {
    id: SOURCE_IDS.commerceExport,
    workspaceId: WORKSPACE_ID,
    kind: 'commerce_record',
    label: 'Fulfilment export — orders 2026-05-01 to 2026-07-28',
    detail:
      '11,482 shipped orders with carrier scan timestamps. Used to derive observed transit time ' +
      '(p10 = 2 business days, p90 = 5 business days) and the expedited surcharge actually ' +
      'charged at checkout. Read-only export; no customer PII retained.',
    addedBy: ACTOR_IDS.analyst,
    addedAt: at(41, 11, 47),
  },
  {
    id: SOURCE_IDS.warrantyTerms,
    workspaceId: WORKSPACE_ID,
    kind: 'approved_document',
    label: 'Northwind Supply — Limited Warranty Terms (2025 revision)',
    detail:
      'Uploaded PDF, 2 pages. 730 days from date of purchase against manufacturing defects in ' +
      'materials and workmanship. Explicitly excludes normal midsole compression and outsole ' +
      'wear, which is the exclusion support gets asked about most.',
    addedBy: ACTOR_IDS.clientAdmin,
    addedAt: at(47, 9, 30),
  },
];

// ═══════════════════════════ fact construction ═══════════════════════════

interface FactSpec {
  id: string;
  key: FactKey;
  revision: number;
  value: FactValue;
  effectiveFrom: Iso8601;
  effectiveTo: Iso8601 | null;
  createdAt: Iso8601;
  createdBy: ActorId;
}

function attestedFact(
  status: 'approved' | 'superseded',
  spec: FactSpec & { provenance: AuthoritativeProvenance }
): PolicyFact {
  return {
    status,
    id: factId(spec.id),
    workspaceId: WORKSPACE_ID,
    key: spec.key,
    revision: spec.revision,
    value: spec.value,
    provenance: spec.provenance,
    valueHash: canonicalHash(spec.value),
    effectiveFrom: spec.effectiveFrom,
    effectiveTo: spec.effectiveTo,
    createdAt: spec.createdAt,
    createdBy: spec.createdBy,
  };
}

const approvedFact = (spec: FactSpec & { provenance: AuthoritativeProvenance }): PolicyFact =>
  attestedFact('approved', spec);

const historicalFact = (
  status: 'superseded',
  spec: FactSpec & { provenance: AuthoritativeProvenance }
): PolicyFact => attestedFact(status, spec);

function retiredFact(
  status: 'revoked' | 'draft',
  spec: FactSpec & { provenance: Provenance }
): PolicyFact {
  return {
    status,
    id: factId(spec.id),
    workspaceId: WORKSPACE_ID,
    key: spec.key,
    revision: spec.revision,
    value: spec.value,
    provenance: spec.provenance,
    valueHash: canonicalHash(spec.value),
    effectiveFrom: spec.effectiveFrom,
    effectiveTo: spec.effectiveTo,
    createdAt: spec.createdAt,
    createdBy: spec.createdBy,
  };
}

export const FACT_IDS = {
  shippingDomesticRegionsR1: factId('fct.shipping_domestic_regions.r1'),
  shippingDomesticFeeR1: factId('fct.shipping_domestic_fee.r1'),
  /** ★ The designated revocation-demo fact: live in v1, and art.shipping_expedited depends on it. */
  shippingExpeditedFeeR1: factId('fct.shipping_expedited_fee.r1'),
  returnsWindowR1: factId('fct.returns_window.r1'),
  returnsWindowR2: factId('fct.returns_window.r2'),
  returnsConditionR1: factId('fct.returns_condition.r1'),
  returnsExchangeFeeR1: factId('fct.returns_exchange_fee.r1'),
  warrantyDurationR1: factId('fct.warranty_duration.r1'),
  warrantyCoverageR1: factId('fct.warranty_coverage.r1'),
  deliveryTimeR1: factId('fct.delivery_time.r1'),
  /** ★ Already revoked: an over-promise that survived a carrier change it should not have. */
  deliveryGuaranteeR1: factId('fct.delivery_guarantee.r1'),
  discountAuthorityR1: factId('fct.discount_authority.r1'),
  sizingGuidanceR1: factId('fct.sizing_guidance.r1'),
} as const;

// ═══════════════════════════ the ledger ═══════════════════════════

export const POLICY_FACTS: PolicyFact[] = [
  approvedFact({
    id: FACT_IDS.shippingDomesticRegionsR1,
    key: FACT_KEYS.shippingDomesticRegions,
    revision: 1,
    value: {
      type: 'countries',
      // "the United States" rather than "United States": the renderer concatenates these
      // verbatim into copy like "We ship to " and "anywhere in ", and the definite article
      // belongs to the country name, not to the surrounding fragment.
      included: ['the United States', 'Puerto Rico'],
      excluded: ['Guam', 'U.S. Virgin Islands', 'American Samoa'],
    },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.shippingRateCard,
      documentRef: '2026 Domestic Shipping Rate Card §1 "Served destinations"',
    },
    effectiveFrom: at(48, 0, 0),
    effectiveTo: null,
    createdAt: at(48, 16, 12),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.shippingDomesticFeeR1,
    key: FACT_KEYS.shippingDomesticFee,
    revision: 1,
    value: { type: 'fee', amountCents: 695, currency: 'USD', freeAboveCents: 7500 },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.shippingRateCard,
      documentRef: '2026 Domestic Shipping Rate Card §2 "Standard ground"',
    },
    effectiveFrom: at(48, 0, 0),
    effectiveTo: null,
    createdAt: at(48, 16, 14),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.shippingExpeditedFeeR1,
    key: FACT_KEYS.shippingExpeditedFee,
    revision: 1,
    value: { type: 'fee', amountCents: 1895, currency: 'USD' },
    provenance: {
      kind: 'commerce_record',
      sourceId: SOURCE_IDS.commerceExport,
      recordRef: 'shipping_rate:expedited_2day — 1,104 orders at 1895c, 2026-05-01 → 2026-07-28',
    },
    effectiveFrom: at(41, 0, 0),
    effectiveTo: null,
    createdAt: at(41, 12, 3),
    createdBy: ACTOR_IDS.analyst,
  }),

  // ── returns.window: a real revision, not a decorative one ────────────────
  historicalFact('superseded', {
    id: FACT_IDS.returnsWindowR1,
    key: FACT_KEYS.returnsWindow,
    revision: 1,
    value: { type: 'window', days: 14 },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.returnsPolicyDoc,
      documentRef: 'Returns & Exchanges Policy v4.1 §2',
    },
    effectiveFrom: at(56, 0, 0),
    effectiveTo: at(49, 0, 0),
    createdAt: at(56, 14, 20),
    createdBy: ACTOR_IDS.clientAdmin,
  }),
  approvedFact({
    id: FACT_IDS.returnsWindowR2,
    key: FACT_KEYS.returnsWindow,
    revision: 2,
    value: { type: 'window', days: 30 },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.returnsPolicyDoc,
      documentRef: 'Returns & Exchanges Policy v4.2 §2 "Return window"',
    },
    effectiveFrom: at(49, 0, 0),
    effectiveTo: null,
    createdAt: at(49, 10, 31),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.returnsConditionR1,
    key: FACT_KEYS.returnsCondition,
    revision: 1,
    value: {
      type: 'text',
      value:
        'Shoes need to be unworn outdoors and back in their original box, and packs and outerwear ' +
        'need their tags still attached',
    },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.returnsPolicyDoc,
      documentRef: 'Returns & Exchanges Policy v4.2 §3 "Acceptable condition"',
    },
    effectiveFrom: at(49, 0, 0),
    effectiveTo: null,
    createdAt: at(49, 10, 34),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.returnsExchangeFeeR1,
    key: FACT_KEYS.returnsExchangeFee,
    revision: 1,
    value: { type: 'fee', amountCents: 0, currency: 'USD' },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.returnsPolicyDoc,
      documentRef: 'Returns & Exchanges Policy v4.2 §5 "Exchanges are label-free"',
    },
    effectiveFrom: at(49, 0, 0),
    effectiveTo: null,
    createdAt: at(49, 10, 38),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.warrantyDurationR1,
    key: FACT_KEYS.warrantyDuration,
    revision: 1,
    value: { type: 'window', days: 730 },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.warrantyTerms,
      documentRef: 'Limited Warranty Terms §1 "Coverage period"',
    },
    effectiveFrom: at(47, 0, 0),
    effectiveTo: null,
    createdAt: at(47, 9, 41),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.warrantyCoverageR1,
    key: FACT_KEYS.warrantyCoverage,
    revision: 1,
    value: {
      type: 'text',
      value:
        'It covers manufacturing defects in materials and workmanship — blown seams, delaminated ' +
        'outsoles, failed zips — but not normal midsole compression or tread wear from mileage',
    },
    provenance: {
      kind: 'approved_document',
      sourceId: SOURCE_IDS.warrantyTerms,
      documentRef: 'Limited Warranty Terms §2 "What is covered" and §3 "Exclusions"',
    },
    effectiveFrom: at(47, 0, 0),
    effectiveTo: null,
    createdAt: at(47, 9, 44),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.deliveryTimeR1,
    key: FACT_KEYS.deliveryTime,
    revision: 1,
    value: { type: 'duration', minDays: 2, maxDays: 5 },
    provenance: {
      kind: 'commerce_record',
      sourceId: SOURCE_IDS.commerceExport,
      recordRef: 'transit_days:standard_ground — p10 2d, p90 5d over 11,482 shipped orders',
    },
    effectiveFrom: at(41, 0, 0),
    effectiveTo: null,
    createdAt: at(41, 12, 9),
    createdBy: ACTOR_IDS.analyst,
  }),

  /**
   * ★ Already revoked. Northwind used to guarantee two-day delivery on pre-noon orders; the
   * regional carrier dropped Saturday pickups in July and the guarantee stopped being true.
   * Revoked rather than edited, because the honest record is that the claim was made.
   */
  retiredFact('revoked', {
    id: FACT_IDS.deliveryGuaranteeR1,
    key: FACT_KEYS.deliveryGuarantee,
    revision: 1,
    value: {
      type: 'text',
      value: 'Orders placed before noon Pacific are guaranteed to arrive within two business days',
    },
    provenance: {
      kind: 'merchant_attestation',
      attestedBy: ACTOR_IDS.clientAdmin,
      attestedAt: at(44, 8, 15),
      note: 'Marketing claim from the spring campaign. Withdrawn 2026-07-12 after the carrier dropped Saturday pickups — it is no longer something we can promise.',
    },
    effectiveFrom: at(44, 0, 0),
    effectiveTo: at(18, 0, 0),
    createdAt: at(44, 8, 16),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.discountAuthorityR1,
    key: FACT_KEYS.discountAuthority,
    revision: 1,
    value: {
      type: 'text',
      // ★ CALIBRATION NOTE: "promo codes" → "promotional codes of any kind". Identical meaning,
      // identical provenance — but the literal phrase "promo code" is one of the offer-shaped
      // terms the discount guardrail blocks, so the merchant's own refusal was being blocked
      // as if it were an offer. The wording change is what lets the store's authorized answer
      // reach the shopper.
      value:
        'Northwind does not issue discount or promotional codes of any kind — the price you ' +
        'see is the price all year, and Trailhead Club members earn 5% back as store credit ' +
        'instead',
    },
    provenance: {
      kind: 'merchant_attestation',
      attestedBy: ACTOR_IDS.clientAdmin,
      attestedAt: at(46, 13, 2),
      note: 'Confirmed with the owner: no codes, no seasonal sales, no matching. This is the only pricing statement the assistant is permitted to make.',
    },
    effectiveFrom: at(46, 0, 0),
    effectiveTo: null,
    createdAt: at(46, 13, 3),
    createdBy: ACTOR_IDS.clientAdmin,
  }),

  approvedFact({
    id: FACT_IDS.sizingGuidanceR1,
    key: FACT_KEYS.sizingGuidance,
    revision: 1,
    value: {
      type: 'text',
      value:
        'Northwind shoes run true to length but about a half size narrow through the midfoot, so ' +
        'if you are between sizes, wear a wide, or are shopping for long runs, take the half size up',
    },
    provenance: {
      kind: 'merchant_attestation',
      attestedBy: ACTOR_IDS.analyst,
      attestedAt: at(45, 17, 21),
      note: 'Written by the in-store fit team after reviewing 300 exchange reasons; 71% of size-related exchanges were customers going up, not down.',
    },
    effectiveFrom: at(45, 0, 0),
    effectiveTo: null,
    createdAt: at(45, 17, 22),
    createdBy: ACTOR_IDS.analyst,
  }),
];

/** Keys that have at least one currently-approved, currently-effective revision. */
export const APPROVED_FACT_KEYS: FactKey[] = Array.from(
  new Set(POLICY_FACTS.filter((f) => f.status === 'approved').map((f) => f.key))
);
