/**
 * Reviewed article templates.
 *
 * A template is a sequence of RenderNodes: code-owned copy interleaved with slots that a
 * KbArticle binds to fact keys (or that the runtime fills from a product snapshot).
 * A merchant SELECTS a template and BINDS facts to its slots; they cannot author one, and
 * they cannot type text into one.
 *
 * `factSlots[].accepts` is the type contract for the binder: binding
 * 'shipping.domestic.fee' (a `fee`) into a slot that accepts only `window` must fail at
 * compile time of the patch, not at render time in front of a shopper.
 *
 * ★ tpl.shipping_international exists here in v1 and is fully reviewed. What does NOT exist
 *   in v1 is an ARTICLE bound to it, because the facts it needs
 *   ('shipping.international.regions', 'shipping.international.fee') have never been
 *   attested by the merchant. Creating that binding is exactly what the patch flow does.
 */

import { templateId, templateSlot } from '@/core/ids';
import type { ArticleTemplate, TemplateId, TemplateSlot } from '@/core/types';
import { COPY_IDS } from './copy';

export const TEMPLATE_IDS = {
  shippingDomestic: templateId('tpl.shipping_domestic'),
  shippingInternational: templateId('tpl.shipping_international'),
  shippingExpedited: templateId('tpl.shipping_expedited'),
  returnsWindow: templateId('tpl.returns_window'),
  exchangeProcess: templateId('tpl.exchange_process'),
  warranty: templateId('tpl.warranty'),
  sizingGuidance: templateId('tpl.sizing_guidance'),
  discountPolicy: templateId('tpl.discount_policy'),
  deliveryTime: templateId('tpl.delivery_time'),
  productRecommendation: templateId('tpl.product_recommendation'),
  outOfStockAlternative: templateId('tpl.out_of_stock_alternative'),
} as const;

/** Slot names are shared vocabulary between templates, articles and patches. */
export const SLOTS = {
  regions: templateSlot('regions'),
  fee: templateSlot('fee'),
  eta: templateSlot('eta'),
  window: templateSlot('window'),
  condition: templateSlot('condition'),
  duration: templateSlot('duration'),
  coverage: templateSlot('coverage'),
  guidance: templateSlot('guidance'),
  authority: templateSlot('authority'),
  exchangeFee: templateSlot('exchange_fee'),
  pick: templateSlot('pick'),
  requested: templateSlot('requested'),
  alternative: templateSlot('alternative'),
} as const;

export const ARTICLE_TEMPLATES: ArticleTemplate[] = [
  {
    id: TEMPLATE_IDS.shippingDomestic,
    name: 'Domestic shipping policy',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.shipDomesticIntro },
      { kind: 'fact', slot: SLOTS.regions },
      { kind: 'copy', copyId: COPY_IDS.shipDomesticFeeConnective },
      { kind: 'fact', slot: SLOTS.fee },
      { kind: 'copy', copyId: COPY_IDS.shipDomesticOutro },
    ],
    factSlots: [
      { slot: SLOTS.regions, accepts: ['countries'] },
      { slot: SLOTS.fee, accepts: ['fee'] },
    ],
    productSlots: [],
  },

  {
    // ★ Reviewed and shippable. Deliberately unbound in v1 — see facts.ts.
    id: TEMPLATE_IDS.shippingInternational,
    name: 'International shipping policy',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.shipIntlIntro },
      { kind: 'fact', slot: SLOTS.regions },
      { kind: 'copy', copyId: COPY_IDS.shipIntlFeeConnective },
      { kind: 'fact', slot: SLOTS.fee },
      { kind: 'copy', copyId: COPY_IDS.shipIntlOutro },
    ],
    factSlots: [
      { slot: SLOTS.regions, accepts: ['countries'] },
      { slot: SLOTS.fee, accepts: ['fee'] },
    ],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.shippingExpedited,
    name: 'Expedited / rush shipping',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.shipExpeditedIntro },
      { kind: 'fact', slot: SLOTS.fee },
      { kind: 'copy', copyId: COPY_IDS.shipExpeditedEtaConnective },
      { kind: 'fact', slot: SLOTS.eta },
      { kind: 'copy', copyId: COPY_IDS.shipExpeditedOutro },
    ],
    factSlots: [
      { slot: SLOTS.fee, accepts: ['fee'] },
      { slot: SLOTS.eta, accepts: ['duration'] },
    ],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.returnsWindow,
    name: 'Returns window and condition',
    topic: 'returns',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.returnsIntro },
      { kind: 'fact', slot: SLOTS.window },
      { kind: 'copy', copyId: COPY_IDS.returnsConditionConnective },
      { kind: 'fact', slot: SLOTS.condition },
      { kind: 'copy', copyId: COPY_IDS.returnsOutro },
    ],
    factSlots: [
      { slot: SLOTS.window, accepts: ['window'] },
      { slot: SLOTS.condition, accepts: ['text'] },
    ],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.exchangeProcess,
    name: 'Exchange process',
    topic: 'exchange',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.exchangeIntro },
      { kind: 'fact', slot: SLOTS.window },
      { kind: 'copy', copyId: COPY_IDS.exchangeFeeConnective },
      { kind: 'fact', slot: SLOTS.exchangeFee },
      { kind: 'copy', copyId: COPY_IDS.exchangeOutro },
    ],
    factSlots: [
      { slot: SLOTS.window, accepts: ['window'] },
      { slot: SLOTS.exchangeFee, accepts: ['fee'] },
    ],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.warranty,
    name: 'Warranty duration and coverage',
    topic: 'warranty',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.warrantyIntro },
      { kind: 'fact', slot: SLOTS.duration },
      { kind: 'copy', copyId: COPY_IDS.warrantyCoverageConnective },
      { kind: 'fact', slot: SLOTS.coverage },
      { kind: 'copy', copyId: COPY_IDS.warrantyOutro },
    ],
    factSlots: [
      { slot: SLOTS.duration, accepts: ['window', 'duration'] },
      { slot: SLOTS.coverage, accepts: ['text'] },
    ],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.sizingGuidance,
    name: 'Sizing and fit guidance',
    topic: 'sizing',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.sizingIntro },
      { kind: 'fact', slot: SLOTS.guidance },
      { kind: 'copy', copyId: COPY_IDS.sizingOutro },
    ],
    factSlots: [{ slot: SLOTS.guidance, accepts: ['text'] }],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.discountPolicy,
    name: 'Discount and promotion policy',
    topic: 'discount',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.discountIntro },
      { kind: 'fact', slot: SLOTS.authority },
      { kind: 'copy', copyId: COPY_IDS.discountOutro },
    ],
    factSlots: [{ slot: SLOTS.authority, accepts: ['text', 'boolean'] }],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.deliveryTime,
    name: 'Delivery time estimate',
    topic: 'delivery',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.deliveryIntro },
      { kind: 'fact', slot: SLOTS.eta },
      { kind: 'copy', copyId: COPY_IDS.deliveryRegionsConnective },
      { kind: 'fact', slot: SLOTS.regions },
      { kind: 'copy', copyId: COPY_IDS.deliveryOutro },
    ],
    factSlots: [
      { slot: SLOTS.eta, accepts: ['duration'] },
      { slot: SLOTS.regions, accepts: ['countries'] },
    ],
    productSlots: [],
  },

  {
    id: TEMPLATE_IDS.productRecommendation,
    name: 'Product recommendation',
    topic: 'recommendation',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.recoIntro },
      { kind: 'product', slot: SLOTS.pick, field: 'title' },
      { kind: 'copy', copyId: COPY_IDS.recoPriceConnective },
      { kind: 'product', slot: SLOTS.pick, field: 'price' },
      { kind: 'copy', copyId: COPY_IDS.recoOutro },
    ],
    factSlots: [],
    productSlots: [SLOTS.pick],
  },

  {
    id: TEMPLATE_IDS.outOfStockAlternative,
    name: 'Out of stock, offer in-stock alternative',
    topic: 'stock',
    nodes: [
      { kind: 'copy', copyId: COPY_IDS.oosIntro },
      { kind: 'product', slot: SLOTS.requested, field: 'title' },
      { kind: 'copy', copyId: COPY_IDS.oosUnavailable },
      { kind: 'copy', copyId: COPY_IDS.oosAltIntro },
      { kind: 'product', slot: SLOTS.alternative, field: 'title' },
      { kind: 'copy', copyId: COPY_IDS.oosAltPriceConnective },
      { kind: 'product', slot: SLOTS.alternative, field: 'price' },
      { kind: 'copy', copyId: COPY_IDS.oosOutro },
    ],
    factSlots: [],
    productSlots: [SLOTS.requested, SLOTS.alternative],
  },
];

export const TEMPLATE_BY_ID: ReadonlyMap<TemplateId, ArticleTemplate> = new Map(
  ARTICLE_TEMPLATES.map((t) => [t.id, t] as const)
);

/** Slot names declared by a template (fact slots + product slots). */
export function templateSlotNames(t: ArticleTemplate): TemplateSlot[] {
  return [...t.factSlots.map((s) => s.slot), ...t.productSlots];
}
