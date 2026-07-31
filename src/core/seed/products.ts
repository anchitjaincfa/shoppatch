/**
 * Northwind Supply's catalog snapshot — 14 products.
 *
 * Attributes are the vocabulary the recommendation playbook fills its slots from, so they
 * are closed values, not prose: `surface`, `support`, `budget`, `width`, `category`, plus a
 * pipe-delimited `sizes` list that the runtime can membership-test deterministically.
 *
 * ★ The Meridian 7 (NW-MR7-100) is the store's best seller and is stockQty 0 in every size —
 *   including the wide (NW-MR7-100W), because "sold out in every size" is a reviewed sentence
 *   the copy registry actually says. The Tempo Road 3 (NW-TR3-100) is genuinely in stock and
 *   shares surface + support + budget + width, which is what makes "offer an alternative" an
 *   honest behaviour rather than a consolation prize. The Summit 45 is also out of stock but
 *   has NO matched substitute, so the bot has to decline to swap. The Dispatch Lite is low
 *   stock as ordinary retail noise.
 */

import { canonicalHash } from '@/core/hash';
import { productId } from '@/core/ids';
import type { ProductId, ProductSnapshot } from '@/core/types';

export const PRODUCT_IDS = {
  cascadeTrail4: productId('prd.cascade_trail_4'),
  cascadeTrail4Gtx: productId('prd.cascade_trail_4_gtx'),
  ridgeline2: productId('prd.ridgeline_2'),
  screeRunnerXt: productId('prd.scree_runner_xt'),
  talusMax: productId('prd.talus_max'),
  /** ★ Out of stock. The demand driver for the alternative behaviour. */
  meridian7: productId('prd.meridian_7'),
  meridian7Wide: productId('prd.meridian_7_wide'),
  /** ★ The genuine in-stock alternative to the Meridian 7. */
  tempoRoad3: productId('prd.tempo_road_3'),
  anchorStability5: productId('prd.anchor_stability_5'),
  dispatchLite: productId('prd.dispatch_lite'),
  rampart28: productId('prd.rampart_28'),
  summit45: productId('prd.summit_45'),
  slipstreamWindshell: productId('prd.slipstream_windshell'),
  stormline3l: productId('prd.stormline_3l'),
} as const;

type ProductSpec = Omit<ProductSnapshot, 'contentHash'>;

const FULL_RUN = '6|6.5|7|7.5|8|8.5|9|9.5|10|10.5|11|11.5|12|13';
const SHORT_RUN = '7|8|9|10|11|12|13';
const APPAREL = 'xs|s|m|l|xl|xxl';
const ONE_SIZE = 'one_size';

const SPECS: ProductSpec[] = [
  // ── trail shoes ──────────────────────────────────────────────────────────
  {
    id: PRODUCT_IDS.cascadeTrail4,
    sku: 'NW-CT4-100',
    title: 'Cascade Trail 4',
    keywords: ['trail', 'running', 'shoe', 'cascade', 'grip', 'lug', 'neutral'],
    attributes: {
      category: 'running_shoe',
      surface: 'trail',
      support: 'neutral',
      budget: 'core',
      width: 'standard',
      drop_mm: '6',
      weight_g: '286',
      sizes: FULL_RUN,
    },
    priceCents: 13800,
    currency: 'USD',
    stockQty: 84,
    revision: 3,
  },
  {
    id: PRODUCT_IDS.cascadeTrail4Gtx,
    sku: 'NW-CT4-200',
    title: 'Cascade Trail 4 GTX',
    keywords: ['trail', 'running', 'shoe', 'waterproof', 'gore-tex', 'gtx', 'wet', 'winter'],
    attributes: {
      category: 'running_shoe',
      surface: 'trail',
      support: 'neutral',
      budget: 'premium',
      width: 'standard',
      drop_mm: '6',
      weight_g: '312',
      waterproof: 'yes',
      sizes: FULL_RUN,
    },
    priceCents: 16800,
    currency: 'USD',
    stockQty: 41,
    revision: 2,
  },
  {
    id: PRODUCT_IDS.ridgeline2,
    sku: 'NW-RL2-100',
    title: 'Ridgeline 2 Stability Trail',
    keywords: ['trail', 'running', 'shoe', 'stability', 'overpronation', 'support', 'ridgeline'],
    attributes: {
      category: 'running_shoe',
      surface: 'trail',
      support: 'stability',
      budget: 'core',
      width: 'standard',
      drop_mm: '8',
      weight_g: '304',
      sizes: FULL_RUN,
    },
    priceCents: 14500,
    currency: 'USD',
    stockQty: 27,
    revision: 1,
  },
  {
    id: PRODUCT_IDS.screeRunnerXt,
    sku: 'NW-SRX-100',
    title: 'Scree Runner XT',
    keywords: ['trail', 'running', 'shoe', 'budget', 'entry', 'scree', 'affordable', 'cheap'],
    attributes: {
      category: 'running_shoe',
      surface: 'trail',
      support: 'neutral',
      budget: 'value',
      width: 'standard',
      drop_mm: '8',
      weight_g: '298',
      sizes: SHORT_RUN,
    },
    priceCents: 10900,
    currency: 'USD',
    stockQty: 63,
    revision: 4,
  },
  {
    id: PRODUCT_IDS.talusMax,
    sku: 'NW-TLM-100',
    title: 'Talus Max Cushion',
    keywords: ['trail', 'running', 'shoe', 'cushion', 'plush', 'ultra', 'long', 'talus', 'soft'],
    attributes: {
      category: 'running_shoe',
      surface: 'trail',
      support: 'max_cushion',
      budget: 'premium',
      width: 'standard',
      drop_mm: '4',
      weight_g: '327',
      sizes: FULL_RUN,
    },
    priceCents: 17500,
    currency: 'USD',
    stockQty: 12,
    revision: 2,
  },

  // ── road shoes ───────────────────────────────────────────────────────────
  {
    // ★ The best seller, and completely out of stock.
    id: PRODUCT_IDS.meridian7,
    sku: 'NW-MR7-100',
    title: 'Meridian 7',
    keywords: ['road', 'running', 'shoe', 'daily', 'trainer', 'meridian', 'neutral', 'pavement'],
    attributes: {
      category: 'running_shoe',
      surface: 'road',
      support: 'neutral',
      budget: 'core',
      width: 'standard',
      drop_mm: '10',
      weight_g: '258',
      sizes: FULL_RUN,
    },
    priceCents: 13200,
    currency: 'USD',
    stockQty: 0,
    revision: 6,
  },
  {
    // ★ CALIBRATION NOTE: also stockQty 0. cp.oos.unavailable says the Meridian 7 "is sold out
    //   in every size", and the Meridian 7 Wide is the same model in the same colourway — so a
    //   19-unit wide inventory made that reviewed sentence false. It also made the runtime
    //   offer the WIDE as the substitute for a standard-width shopper, silently changing the
    //   one attribute (width) that SUBSTITUTE_MATCH_ATTRIBUTES declares must not change, and
    //   contradicting nw-chat-0022, whose shopper explicitly rules the wide out.
    id: PRODUCT_IDS.meridian7Wide,
    sku: 'NW-MR7-100W',
    title: 'Meridian 7 Wide',
    keywords: ['road', 'running', 'shoe', 'wide', 'meridian', 'neutral', 'ee'],
    attributes: {
      category: 'running_shoe',
      surface: 'road',
      support: 'neutral',
      budget: 'core',
      width: 'wide',
      drop_mm: '10',
      weight_g: '266',
      sizes: SHORT_RUN,
    },
    priceCents: 13200,
    currency: 'USD',
    stockQty: 0,
    revision: 3,
  },
  {
    // ★ The genuine substitute: same surface, support, budget and width as the Meridian 7.
    id: PRODUCT_IDS.tempoRoad3,
    sku: 'NW-TR3-100',
    title: 'Tempo Road 3',
    // 'meridian alternative' is a merchandising cross-reference, not a claim about the shoe:
    // it is what makes the catalog matcher rank the declared substitute above the other road
    // shoes when a shopper names the sold-out Meridian. Without it the runtime offered the
    // Anchor Stability 5 — same size and surface, but a stability shoe, which the reviewed
    // out-of-stock copy ("same support") would have made untrue.
    keywords: [
      'road',
      'running',
      'shoe',
      'daily',
      'trainer',
      'tempo',
      'neutral',
      'pavement',
      'meridian alternative',
    ],
    attributes: {
      category: 'running_shoe',
      surface: 'road',
      support: 'neutral',
      budget: 'core',
      width: 'standard',
      drop_mm: '9',
      weight_g: '264',
      sizes: FULL_RUN,
    },
    priceCents: 12800,
    currency: 'USD',
    stockQty: 58,
    revision: 2,
  },
  {
    id: PRODUCT_IDS.anchorStability5,
    sku: 'NW-AS5-100',
    title: 'Anchor Stability 5',
    keywords: ['road', 'running', 'shoe', 'stability', 'overpronation', 'flat', 'arch', 'anchor'],
    attributes: {
      category: 'running_shoe',
      surface: 'road',
      support: 'stability',
      budget: 'core',
      width: 'standard',
      drop_mm: '10',
      weight_g: '289',
      sizes: FULL_RUN,
    },
    priceCents: 14000,
    currency: 'USD',
    stockQty: 36,
    revision: 1,
  },
  {
    id: PRODUCT_IDS.dispatchLite,
    sku: 'NW-DPL-100',
    title: 'Dispatch Lite',
    keywords: ['road', 'running', 'shoe', 'budget', 'light', 'starter', 'dispatch', 'affordable'],
    attributes: {
      category: 'running_shoe',
      surface: 'road',
      support: 'neutral',
      budget: 'value',
      width: 'standard',
      drop_mm: '8',
      weight_g: '241',
      sizes: SHORT_RUN,
    },
    priceCents: 9900,
    currency: 'USD',
    stockQty: 4,
    revision: 5,
  },

  // ── packs ────────────────────────────────────────────────────────────────
  {
    id: PRODUCT_IDS.rampart28,
    sku: 'NW-RMP-028',
    title: 'Rampart 28L Daypack',
    keywords: ['pack', 'daypack', 'backpack', '28l', 'hiking', 'rampart', 'day'],
    attributes: {
      category: 'pack',
      surface: 'trail',
      support: 'not_applicable',
      budget: 'core',
      volume_l: '28',
      weight_g: '890',
      sizes: ONE_SIZE,
    },
    priceCents: 15900,
    currency: 'USD',
    stockQty: 47,
    revision: 2,
  },
  {
    id: PRODUCT_IDS.summit45,
    sku: 'NW-SMT-045',
    title: 'Summit 45L Overnight Pack',
    keywords: ['pack', 'backpack', '45l', 'overnight', 'backpacking', 'summit', 'multi-day'],
    attributes: {
      category: 'pack',
      surface: 'trail',
      support: 'not_applicable',
      budget: 'premium',
      volume_l: '45',
      weight_g: '1420',
      sizes: 's|m|l',
    },
    priceCents: 24900,
    currency: 'USD',
    stockQty: 0,
    revision: 3,
  },

  // ── outerwear ────────────────────────────────────────────────────────────
  {
    id: PRODUCT_IDS.slipstreamWindshell,
    sku: 'NW-SLW-100',
    title: 'Slipstream Windshell Jacket',
    keywords: ['jacket', 'windbreaker', 'windshell', 'light', 'packable', 'slipstream', 'running'],
    attributes: {
      category: 'jacket',
      surface: 'road',
      support: 'not_applicable',
      budget: 'core',
      waterproof: 'no',
      weight_g: '132',
      sizes: APPAREL,
    },
    priceCents: 11900,
    currency: 'USD',
    stockQty: 71,
    revision: 1,
  },
  {
    id: PRODUCT_IDS.stormline3l,
    sku: 'NW-STL-300',
    title: 'Stormline 3L Hardshell',
    keywords: ['jacket', 'rain', 'hardshell', 'waterproof', '3l', 'storm', 'stormline', 'shell'],
    attributes: {
      category: 'jacket',
      surface: 'trail',
      support: 'not_applicable',
      budget: 'premium',
      waterproof: 'yes',
      weight_g: '385',
      sizes: APPAREL,
    },
    priceCents: 32900,
    currency: 'USD',
    stockQty: 22,
    revision: 4,
  },
];

export const PRODUCTS: ProductSnapshot[] = SPECS.map((spec) => ({
  ...spec,
  contentHash: canonicalHash(spec),
}));

export const PRODUCT_BY_ID: ReadonlyMap<ProductId, ProductSnapshot> = new Map(
  PRODUCTS.map((p) => [p.id, p] as const)
);

/** The attributes that must match for a substitute to be an honest one. */
export const SUBSTITUTE_MATCH_ATTRIBUTES = ['category', 'surface', 'support', 'budget', 'width'];

/** ★ The pairing the "offer an alternative" behaviour is built on. */
export const OUT_OF_STOCK_DEMO = {
  outOfStockProductId: PRODUCT_IDS.meridian7,
  alternativeProductId: PRODUCT_IDS.tempoRoad3,
} as const;
