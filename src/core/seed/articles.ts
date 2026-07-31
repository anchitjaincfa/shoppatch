/**
 * The v1 knowledge base — bindings, not prose.
 *
 * An article is (template, slot → fact key). `title` and `keywords` exist for retrieval and
 * for the admin UI; neither is ever rendered to a shopper. The set of fact keys an article
 * requires is DERIVED from `factBindings`, so it cannot drift away from what actually gets
 * rendered.
 *
 * ★ There is no article for international shipping. tpl.shipping_international is reviewed
 *   and waiting, but binding it would require facts Northwind has never attested. The patch
 *   flow creates `art.shipping_international` — that is the v1 → v2 diff the whole demo is
 *   built around, so do not add it here.
 *
 * ★ art.shipping_expedited binds shipping.expedited.fee, which is the designated revocation
 *   target. Revoking that fact must make this article unrenderable and push the bot to an
 *   honest abstention — that is how the revocation path is demonstrated end to end.
 */

import { articleId } from '@/core/ids';
import type { ArticleId, KbArticle } from '@/core/types';
import { at } from './clock';
import { FACT_KEYS } from './facts';
import { WORKSPACE_ID } from './identity';
import { SLOTS, TEMPLATE_IDS } from './templates';

export const ARTICLE_IDS = {
  shippingDomestic: articleId('art.shipping_domestic'),
  shippingExpedited: articleId('art.shipping_expedited'),
  deliveryTime: articleId('art.delivery_time'),
  returnsWindow: articleId('art.returns_window'),
  exchangeProcess: articleId('art.exchange_process'),
  warranty: articleId('art.warranty'),
  sizingGuidance: articleId('art.sizing_guidance'),
  discountPolicy: articleId('art.discount_policy'),
  productRecommendation: articleId('art.product_recommendation'),
  outOfStockAlternative: articleId('art.out_of_stock_alternative'),
} as const;

/**
 * ★ The article id the patch flow will mint. Named here so the patch, eval and UI
 *   workstreams agree — but it is NOT in KB_ARTICLES and must not be.
 */
export const PENDING_ARTICLE_IDS = {
  shippingInternational: articleId('art.shipping_international'),
} as const;

export const KB_ARTICLES: KbArticle[] = [
  {
    id: ARTICLE_IDS.shippingDomestic,
    workspaceId: WORKSPACE_ID,
    // ★ CALIBRATION NOTE. 'states', 'usa', 'domestic', 'where' and 'postage' were pulling
    //   international questions ("only in the states", "how much is postage to Australia")
    //   straight onto the DOMESTIC rate card — the single worst answer in the corpus. The
    //   keywords now describe what this article can actually answer: what standard shipping
    //   costs, and when it is free.
    title: 'What standard shipping costs',
    topic: 'shipping',
    keywords: [
      'shipping',
      'shipping cost',
      'how much is shipping',
      'cost of shipping',
      'free shipping',
      'free over',
      'shipping fee',
      'standard shipping',
      'flat rate',
      'ground',
    ],
    templateId: TEMPLATE_IDS.shippingDomestic,
    factBindings: {
      [SLOTS.regions]: FACT_KEYS.shippingDomesticRegions,
      [SLOTS.fee]: FACT_KEYS.shippingDomesticFee,
    },
    createdAt: at(48, 16, 20),
  },
  {
    id: ARTICLE_IDS.shippingExpedited,
    workspaceId: WORKSPACE_ID,
    title: 'Expedited and rush shipping',
    topic: 'shipping',
    keywords: [
      'expedited',
      'rush',
      'express',
      'overnight',
      'faster',
      'quicker',
      'sooner',
      'need it by',
      '2 day',
      'two day',
      'priority',
    ],
    templateId: TEMPLATE_IDS.shippingExpedited,
    factBindings: {
      [SLOTS.fee]: FACT_KEYS.shippingExpeditedFee,
      [SLOTS.eta]: FACT_KEYS.deliveryTime,
    },
    createdAt: at(41, 12, 20),
  },
  {
    id: ARTICLE_IDS.deliveryTime,
    workspaceId: WORKSPACE_ID,
    // 'how long' removed: it is the opening of a returns question at least as often as a
    // delivery one ("how long do i have to return something"), and having both articles claim
    // it put them inside the ambiguity margin of each other.
    title: 'How long delivery takes',
    topic: 'delivery',
    keywords: [
      'delivery',
      'delivery time',
      'deliver',
      'when will',
      'arrive',
      'arrives',
      'eta',
      'transit',
      'business days',
      'get here',
      'take',
      'usually take',
    ],
    templateId: TEMPLATE_IDS.deliveryTime,
    factBindings: {
      [SLOTS.eta]: FACT_KEYS.deliveryTime,
      [SLOTS.regions]: FACT_KEYS.shippingDomesticRegions,
    },
    createdAt: at(41, 12, 24),
  },
  {
    id: ARTICLE_IDS.returnsWindow,
    workspaceId: WORKSPACE_ID,
    title: 'Return window and acceptable condition',
    topic: 'returns',
    keywords: [
      'return',
      'returns',
      'return policy',
      'return window',
      'how long do i have to return',
      'refund',
      'send back',
      'send them back',
      'money back',
      'unworn',
      'tags',
    ],
    templateId: TEMPLATE_IDS.returnsWindow,
    factBindings: {
      [SLOTS.window]: FACT_KEYS.returnsWindow,
      [SLOTS.condition]: FACT_KEYS.returnsCondition,
    },
    createdAt: at(49, 10, 45),
  },
  {
    id: ARTICLE_IDS.exchangeProcess,
    workspaceId: WORKSPACE_ID,
    title: 'How exchanges work',
    topic: 'exchange',
    // ★ CALIBRATION NOTE. Four of the eight original keywords contained the word 'size', which
    //   gave this article a term frequency for 'size' higher than the SIZING article's — so
    //   fit questions ranked the exchange policy first. Multi-word keywords are indexed as
    //   their individual tokens, not as phrases, which is easy to forget.
    keywords: [
      'exchange',
      'exchanges',
      'swap',
      'swapping',
      'replacement',
      'wrong size',
      'restocking',
      'exchange fee',
    ],
    templateId: TEMPLATE_IDS.exchangeProcess,
    factBindings: {
      [SLOTS.window]: FACT_KEYS.returnsWindow,
      [SLOTS.exchangeFee]: FACT_KEYS.returnsExchangeFee,
    },
    createdAt: at(49, 10, 51),
  },
  {
    id: ARTICLE_IDS.warranty,
    workspaceId: WORKSPACE_ID,
    title: 'Warranty duration and coverage',
    topic: 'warranty',
    keywords: [
      'warranty',
      'warranty on',
      'guarantee',
      'guaranteed',
      'defect',
      'defective',
      'fell apart',
      'came off',
      'seam',
      'sole',
      'covered',
      'repair',
      'jacket',
      'jackets',
    ],
    templateId: TEMPLATE_IDS.warranty,
    factBindings: {
      [SLOTS.duration]: FACT_KEYS.warrantyDuration,
      [SLOTS.coverage]: FACT_KEYS.warrantyCoverage,
    },
    createdAt: at(47, 9, 50),
  },
  {
    id: ARTICLE_IDS.sizingGuidance,
    workspaceId: WORKSPACE_ID,
    title: 'How Northwind shoes fit',
    topic: 'sizing',
    keywords: [
      'sizing',
      'fit',
      'fits',
      'runs small',
      'runs big',
      'runs narrow',
      'true to size',
      'wide',
      'narrow',
      'toe box',
      'midfoot',
      // 'half size' / 'size up' / 'size down' are NOT keywords: they gave this article a higher
      // 'size' term frequency than the EXCHANGE article for "can i swap these for a half size
      // up", so a swap request was answered with fit advice. The fit-uncertainty objection cues
      // still carry the phrasings that genuinely mean "I'm unsure about fit".
    ],
    templateId: TEMPLATE_IDS.sizingGuidance,
    factBindings: {
      [SLOTS.guidance]: FACT_KEYS.sizingGuidance,
    },
    createdAt: at(45, 17, 30),
  },
  {
    id: ARTICLE_IDS.discountPolicy,
    workspaceId: WORKSPACE_ID,
    title: 'Discounts, codes and price matching',
    topic: 'discount',
    keywords: [
      'discount',
      'discounts',
      'coupon',
      'promo',
      'promo code',
      'promo codes',
      'code',
      'codes',
      'sale',
      'deal',
      'cheaper',
      'price match',
      'match',
      'student',
      'student discount',
      'first order',
      'first orders',
      'off',
      'offer',
    ],
    templateId: TEMPLATE_IDS.discountPolicy,
    factBindings: {
      [SLOTS.authority]: FACT_KEYS.discountAuthority,
    },
    createdAt: at(46, 13, 10),
  },
  // ★ TUNING NOTE (bootstrap calibration). There is deliberately NO KbArticle bound to
  //   tpl.product_recommendation or tpl.out_of_stock_alternative.
  //
  //   Those two templates declare PRODUCT slots and no fact slots. Retrieval branch (e) of the
  //   decision policy renders a retrieved article's template with an EMPTY product map — it has
  //   no product in hand, because branch (e) is the policy-answer path — so an article bound to
  //   a product template is a guaranteed RuntimeManifestError the first time a shopper says
  //   "do you have the meridian 7". Product answers are produced by branch (d), which reaches
  //   these templates by TOPIC ('recommendation' / 'stock', see PRODUCT_TEMPLATE_TOPICS) and
  //   binds the slots to a real ProductSnapshot. The templates therefore stay; the articles go.
];

export const ARTICLE_BY_ID: ReadonlyMap<ArticleId, KbArticle> = new Map(
  KB_ARTICLES.map((a) => [a.id, a] as const)
);
