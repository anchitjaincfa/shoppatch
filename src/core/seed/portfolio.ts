/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SCENARIO DATA — NOT OBSERVED RESULTS.
 *
 * Every number in this file is invented for a fictional agency (Foothill Digital) managing
 * twelve fictional client stores. None of it was produced by running the ShopPatch runtime
 * over anything. It exists so the agency portfolio view has something shaped like a real
 * book of business to render.
 *
 * The UI MUST label this as scenario data wherever it appears. `dataOrigin: 'scenario_seed'`
 * is carried on every row for exactly that reason — a portfolio row is never allowed to
 * masquerade as a measured outcome. The one workspace with real, replayed runtime data is
 * Northwind Supply, and it is deliberately NOT in this list.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { Iso8601 } from '@/core/types';
import { at } from './clock';

export type PortfolioStatus = 'healthy' | 'watch' | 'needs_attention' | 'onboarding';

export interface PortfolioClient {
  /** Not a WorkspaceId — these workspaces do not exist. Deliberately a plain string. */
  slug: string;
  name: string;
  vertical: string;
  /** Always 'scenario_seed'. Rendered as a badge next to every metric. */
  dataOrigin: 'scenario_seed';
  status: PortfolioStatus;
  /** 0–100. Composite of answer rate, grounding rate and open-cluster age. */
  healthScore: number;
  conversations30d: number;
  /** Share of turns that ended in an abstention or an unanswered gap, in basis points. */
  gapRateBps: number;
  openClusters: number;
  topGapTopic: string;
  patchesPromoted90d: number;
  lastPromotedAt: Iso8601 | null;
  /** Escalations that reached a human, 30 days. */
  escalations30d: number;
  note: string;
}

export const PORTFOLIO_CLIENTS: PortfolioClient[] = [
  {
    slug: 'harbor-and-pine',
    name: 'Harbor & Pine',
    vertical: 'Home goods',
    dataOrigin: 'scenario_seed',
    status: 'healthy',
    healthScore: 91,
    conversations30d: 1_842,
    gapRateBps: 410,
    openClusters: 1,
    topGapTopic: 'Assembly instructions for the Dover shelving',
    patchesPromoted90d: 6,
    lastPromotedAt: at(9, 14, 20),
    escalations30d: 22,
    note: 'Best-run account in the book. Ops lead answers policy tasks within a day.',
  },
  {
    slug: 'cobalt-cycles',
    name: 'Cobalt Cycles',
    vertical: 'Bikes & components',
    dataOrigin: 'scenario_seed',
    status: 'watch',
    healthScore: 78,
    conversations30d: 3_106,
    gapRateBps: 1_180,
    openClusters: 3,
    topGapTopic: 'Frame sizing by rider height',
    patchesPromoted90d: 4,
    lastPromotedAt: at(21, 11, 5),
    escalations30d: 71,
    note: 'Sizing cluster has been open 3 weeks — the fit chart exists on paper but has never been attested.',
  },
  {
    slug: 'meadowlark-baking',
    name: 'Meadowlark Baking Co.',
    vertical: 'Specialty food',
    dataOrigin: 'scenario_seed',
    status: 'healthy',
    healthScore: 88,
    conversations30d: 964,
    gapRateBps: 520,
    openClusters: 1,
    topGapTopic: 'Allergen handling for shared equipment',
    patchesPromoted90d: 3,
    lastPromotedAt: at(15, 9, 48),
    escalations30d: 14,
    note: 'Allergen cluster is deliberately left to a human — correct call, not a failure.',
  },
  {
    slug: 'quarry-outfitters',
    name: 'Quarry Outfitters',
    vertical: 'Climbing gear',
    dataOrigin: 'scenario_seed',
    status: 'needs_attention',
    healthScore: 61,
    conversations30d: 2_477,
    gapRateBps: 2_240,
    openClusters: 6,
    topGapTopic: 'Rope retirement and inspection policy',
    patchesPromoted90d: 1,
    lastPromotedAt: at(48, 16, 12),
    escalations30d: 138,
    note: 'Six open clusters and one promotion in 90 days. Nobody on the client side owns policy tasks.',
  },
  {
    slug: 'north-fork-coffee',
    name: 'North Fork Coffee',
    vertical: 'Coffee subscription',
    dataOrigin: 'scenario_seed',
    status: 'healthy',
    healthScore: 94,
    conversations30d: 4_318,
    gapRateBps: 290,
    openClusters: 0,
    topGapTopic: '—',
    patchesPromoted90d: 9,
    lastPromotedAt: at(4, 10, 2),
    escalations30d: 31,
    note: 'Subscription pause/skip policy is fully attested, which is why the gap rate is so low.',
  },
  {
    slug: 'verity-optics',
    name: 'Verity Optics',
    vertical: 'Eyewear',
    dataOrigin: 'scenario_seed',
    status: 'watch',
    healthScore: 74,
    conversations30d: 1_530,
    gapRateBps: 1_460,
    openClusters: 2,
    topGapTopic: 'Prescription lens turnaround time',
    patchesPromoted90d: 2,
    lastPromotedAt: at(33, 13, 37),
    escalations30d: 44,
    note: 'Lab turnaround varies by prescription; the merchant has not been willing to commit to a range.',
  },
  {
    slug: 'ash-and-ember',
    name: 'Ash & Ember',
    vertical: 'Grills & outdoor cooking',
    dataOrigin: 'scenario_seed',
    status: 'watch',
    healthScore: 71,
    conversations30d: 2_015,
    gapRateBps: 1_610,
    openClusters: 4,
    topGapTopic: 'Freight delivery for items over 150 lb',
    patchesPromoted90d: 3,
    lastPromotedAt: at(26, 15, 55),
    escalations30d: 89,
    note: 'Freight is the classic unattested policy — the carrier quotes case by case.',
  },
  {
    slug: 'tidewater-swim',
    name: 'Tidewater Swim',
    vertical: 'Swimwear',
    dataOrigin: 'scenario_seed',
    status: 'needs_attention',
    healthScore: 58,
    conversations30d: 3_744,
    gapRateBps: 2_680,
    openClusters: 7,
    topGapTopic: 'Hygiene rules on swimwear returns',
    patchesPromoted90d: 0,
    lastPromotedAt: null,
    escalations30d: 201,
    note: 'Onboarded 60 days ago and has never promoted a patch. Highest-risk account in the portfolio.',
  },
  {
    slug: 'glasswing-plants',
    name: 'Glasswing Plants',
    vertical: 'Houseplants',
    dataOrigin: 'scenario_seed',
    status: 'healthy',
    healthScore: 86,
    conversations30d: 1_188,
    gapRateBps: 640,
    openClusters: 1,
    topGapTopic: 'Shipping live plants to cold states in winter',
    patchesPromoted90d: 5,
    lastPromotedAt: at(11, 17, 9),
    escalations30d: 19,
    note: 'Seasonal cluster; reopens every autumn, which the trend view makes obvious.',
  },
  {
    slug: 'brass-tacks-supply',
    name: 'Brass Tacks Supply',
    vertical: 'Hardware & tools',
    dataOrigin: 'scenario_seed',
    status: 'watch',
    healthScore: 76,
    conversations30d: 2_890,
    gapRateBps: 1_320,
    openClusters: 3,
    topGapTopic: 'Trade-account pricing eligibility',
    patchesPromoted90d: 4,
    lastPromotedAt: at(19, 8, 44),
    escalations30d: 63,
    note: 'Pricing questions are guardrailed off, so the gap rate is honest rather than papered over.',
  },
  {
    slug: 'lumen-paper',
    name: 'Lumen Paper Goods',
    vertical: 'Stationery',
    dataOrigin: 'scenario_seed',
    status: 'healthy',
    healthScore: 90,
    conversations30d: 702,
    gapRateBps: 380,
    openClusters: 0,
    topGapTopic: '—',
    patchesPromoted90d: 2,
    lastPromotedAt: at(28, 12, 30),
    escalations30d: 8,
    note: 'Small catalog, small surface area, almost nothing left unanswered.',
  },
  {
    slug: 'ridgeback-pet',
    name: 'Ridgeback Pet Co.',
    vertical: 'Pet supplies',
    dataOrigin: 'scenario_seed',
    status: 'onboarding',
    healthScore: 52,
    conversations30d: 274,
    gapRateBps: 3_110,
    openClusters: 5,
    topGapTopic: 'Autoship cancellation terms',
    patchesPromoted90d: 0,
    lastPromotedAt: null,
    escalations30d: 12,
    note: 'Nine days in. High gap rate is expected during onboarding and should not be read as a failure.',
  },
];

/** Roll-up shown at the top of the agency view. Arithmetic over the rows above — nothing else. */
export const PORTFOLIO_SUMMARY = {
  dataOrigin: 'scenario_seed' as const,
  clientCount: PORTFOLIO_CLIENTS.length,
  conversations30d: PORTFOLIO_CLIENTS.reduce((n, c) => n + c.conversations30d, 0),
  openClusters: PORTFOLIO_CLIENTS.reduce((n, c) => n + c.openClusters, 0),
  patchesPromoted90d: PORTFOLIO_CLIENTS.reduce((n, c) => n + c.patchesPromoted90d, 0),
  escalations30d: PORTFOLIO_CLIENTS.reduce((n, c) => n + c.escalations30d, 0),
  needsAttention: PORTFOLIO_CLIENTS.filter((c) => c.status === 'needs_attention').length,
  /** Conversation-weighted, so a 274-conversation onboarding account cannot skew the book. */
  weightedGapRateBps: Math.round(
    PORTFOLIO_CLIENTS.reduce((n, c) => n + c.gapRateBps * c.conversations30d, 0) /
      PORTFOLIO_CLIENTS.reduce((n, c) => n + c.conversations30d, 0)
  ),
};
