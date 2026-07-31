/**
 * Derived metrics for the Overview surface — counted, never estimated.
 *
 * WHAT IS DELIBERATELY NOT HERE, and must not be added later:
 *   • revenue at risk / recovered sales — ShopPatch sees no orders, no carts, no basket values.
 *     Any figure in dollars would be a number we made up next to numbers we counted, which is
 *     the fastest way to make the honest ones untrustworthy too.
 *   • "confidence" percentages — clustering is a deterministic lexical grouping. A percentage
 *     would imply a probability model that does not exist.
 *   • projected or forecast gap volume — one month of a seeded corpus forecasts nothing.
 * Every field below is arithmetic over GapEvents that the runtime actually recorded. If a metric
 * cannot be computed honestly from the corpus, it is absent — an empty panel is a true statement.
 */

import { GAP_REASON_CODES } from '@/core/types';
import type { ClusterId, GapCluster, GapEvent, GapId, GapReasonCode, Iso8601 } from '@/core/types';
import { compareStrings } from './config';

const DAY_MS = 86_400_000;

export interface DailyGapCount {
  /** UTC calendar day, 'YYYY-MM-DD'. */
  date: string;
  count: number;
}

export interface ClusterVolume {
  clusterId: ClusterId;
  label: string;
  gapCount: number;
  /** gapCount / totalGaps, 0 when the corpus is empty. A share of gaps — not of revenue. */
  shareOfGaps: number;
  reasonCounts: Record<GapReasonCode, number>;
  firstSeen: Iso8601 | null;
  lastSeen: Iso8601 | null;
  /** Derived, since GapCluster has nowhere to store it. One shopper is not a pattern. */
  singleton: boolean;
}

export interface GapMetrics {
  totalGaps: number;
  totalBotRuns: number;
  /**
   * gaps ÷ bot runs. NULL when there are no runs: 0/0 is not "a 0% gap rate", and showing 0%
   * for an empty corpus would be a false claim of health.
   */
  gapRate: number | null;
  gapsByReasonCode: Record<GapReasonCode, number>;
  clusterVolumes: ClusterVolume[];
  /** Contiguous UTC days from the first to the last gap; days with no gaps are explicit zeros. */
  daily: DailyGapCount[];
  firstSeen: Iso8601 | null;
  lastSeen: Iso8601 | null;
  /** Gaps that appear in at least one cluster of the analysis being reported. */
  clusteredGapCount: number;
  singletonClusterCount: number;
}

export function emptyReasonCounts(): Record<GapReasonCode, number> {
  const out = {} as Record<GapReasonCode, number>;
  for (const code of GAP_REASON_CODES) out[code] = 0;
  return out;
}

/** UTC calendar day of an Iso8601 instant. UTC on purpose: a local day depends on the viewer. */
export function utcDay(at: Iso8601): string {
  return new Date(Date.parse(at)).toISOString().slice(0, 10);
}

function range(gaps: readonly GapEvent[]): { first: Iso8601 | null; last: Iso8601 | null } {
  let first: Iso8601 | null = null;
  let last: Iso8601 | null = null;
  for (const gap of gaps) {
    if (first === null || compareStrings(gap.createdAt, first) < 0) first = gap.createdAt;
    if (last === null || compareStrings(gap.createdAt, last) > 0) last = gap.createdAt;
  }
  return { first, last };
}

/** Real timestamps only: buckets are built from `GapEvent.createdAt`, never from a synthetic curve. */
export function dailySeries(gaps: readonly GapEvent[]): DailyGapCount[] {
  if (gaps.length === 0) return [];
  const counts = new Map<string, number>();
  for (const gap of gaps) {
    const day = utcDay(gap.createdAt);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const days = [...counts.keys()].sort(compareStrings);
  const startMs = Date.parse(`${days[0]}T00:00:00.000Z`);
  const endMs = Date.parse(`${days[days.length - 1]}T00:00:00.000Z`);
  const series: DailyGapCount[] = [];
  for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
    const day = new Date(ms).toISOString().slice(0, 10);
    series.push({ date: day, count: counts.get(day) ?? 0 });
  }
  return series;
}

export function gapsByReasonCode(gaps: readonly GapEvent[]): Record<GapReasonCode, number> {
  const counts = emptyReasonCounts();
  for (const gap of gaps) counts[gap.reasonCode] += 1;
  return counts;
}

export interface GapMetricsInput {
  gaps: readonly GapEvent[];
  clusters: readonly GapCluster[];
  /** Denominator for the gap rate: every bot turn, gap or not. Supplied by the caller/store. */
  totalBotRuns: number;
}

export function computeGapMetrics(input: GapMetricsInput): GapMetrics {
  const { gaps, clusters, totalBotRuns } = input;
  const byId = new Map<GapId, GapEvent>(gaps.map((g) => [g.id, g]));
  const total = gaps.length;
  const overall = range(gaps);

  const clusteredIds = new Set<GapId>();
  const clusterVolumes: ClusterVolume[] = clusters.map((cluster) => {
    const members = cluster.memberGapIds
      .map((id) => byId.get(id))
      .filter((g): g is GapEvent => g !== undefined);
    for (const member of members) clusteredIds.add(member.id);
    const memberRange = range(members);
    const reasonCounts = emptyReasonCounts();
    for (const member of members) reasonCounts[member.reasonCode] += 1;
    return {
      clusterId: cluster.id,
      label: cluster.label,
      gapCount: members.length,
      shareOfGaps: total === 0 ? 0 : members.length / total,
      reasonCounts,
      firstSeen: memberRange.first,
      lastSeen: memberRange.last,
      singleton: cluster.memberGapIds.length === 1,
    };
  });

  return {
    totalGaps: total,
    totalBotRuns,
    gapRate: totalBotRuns === 0 ? null : total / totalBotRuns,
    gapsByReasonCode: gapsByReasonCode(gaps),
    clusterVolumes,
    daily: dailySeries(gaps),
    firstSeen: overall.first,
    lastSeen: overall.last,
    clusteredGapCount: clusteredIds.size,
    singletonClusterCount: clusters.filter((c) => c.memberGapIds.length === 1).length,
  };
}
