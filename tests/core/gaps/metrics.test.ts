/**
 * Metrics arithmetic, checked against a fixture small enough to compute by hand.
 *
 * Five gaps, three distinct days out of four, twenty bot runs. Every number below was worked out
 * on paper first; if the implementation disagrees, the implementation is wrong.
 */

import { describe, expect, it } from 'vitest';
import { clusterId, gapId, iso } from '@/core/ids';
import { computeGapMetrics, dailySeries, gapsByReasonCode, utcDay } from '@/core/gaps/metrics';
import type { GapCluster, GapEvent } from '@/core/types';
import { CORPUS, WS, makeGap } from './fixtures';

const G = (id: string, at: string, reasonCode: GapEvent['reasonCode']): GapEvent =>
  makeGap({ id, question: 'q', reasonCode, createdAt: iso(at) });

const GAPS: GapEvent[] = [
  G('gap_a', '2026-07-01T09:00:00.000Z', 'below_threshold'),
  G('gap_b', '2026-07-01T18:00:00.000Z', 'below_threshold'),
  G('gap_c', '2026-07-03T10:00:00.000Z', 'missing_required_fact'),
  G('gap_d', '2026-07-04T11:00:00.000Z', 'missing_required_fact'),
  G('gap_e', '2026-07-04T23:59:00.000Z', 'out_of_stock_no_alternative'),
];

const cluster = (id: string, label: string, members: string[]): GapCluster => ({
  id: clusterId(id),
  workspaceId: WS,
  analysisRunId: 'ana_0001' as GapCluster['analysisRunId'],
  label,
  topTerms: [],
  memberGapIds: members.map(gapId),
  exemplarQuestions: [],
  suggestedFactKeys: [],
  status: 'open',
});

const CLUSTERS: GapCluster[] = [
  cluster('cls_1', 'first', ['gap_a', 'gap_b', 'gap_c']),
  cluster('cls_2', 'second', ['gap_d']),
  cluster('cls_3', 'third', ['gap_e']),
];

describe('computeGapMetrics', () => {
  const metrics = computeGapMetrics({ gaps: GAPS, clusters: CLUSTERS, totalBotRuns: 20 });

  it('counts totals and the gap rate', () => {
    expect(metrics.totalGaps).toBe(5);
    expect(metrics.totalBotRuns).toBe(20);
    expect(metrics.gapRate).toBe(0.25);
    expect(metrics.clusteredGapCount).toBe(5);
    expect(metrics.singletonClusterCount).toBe(2);
  });

  it('counts by reason code, with an explicit zero for codes that did not occur', () => {
    expect(metrics.gapsByReasonCode).toEqual({
      below_threshold: 2,
      missing_required_fact: 2,
      fact_revoked: 0,
      ambiguous_tie: 0,
      out_of_stock_no_alternative: 1,
      objection_requires_fact: 0,
    });
  });

  it('buckets real timestamps into contiguous UTC days, zero-filling the quiet day', () => {
    expect(metrics.daily).toEqual([
      { date: '2026-07-01', count: 2 },
      { date: '2026-07-02', count: 0 },
      { date: '2026-07-03', count: 1 },
      { date: '2026-07-04', count: 2 },
    ]);
    expect(metrics.daily.reduce((acc, d) => acc + d.count, 0)).toBe(metrics.totalGaps);
  });

  it('reports first and last seen from the corpus, overall and per cluster', () => {
    expect(metrics.firstSeen).toBe('2026-07-01T09:00:00.000Z');
    expect(metrics.lastSeen).toBe('2026-07-04T23:59:00.000Z');

    const [first, second, third] = metrics.clusterVolumes;
    expect(first).toEqual({
      clusterId: 'cls_1',
      label: 'first',
      gapCount: 3,
      shareOfGaps: 0.6,
      reasonCounts: {
        below_threshold: 2,
        missing_required_fact: 1,
        fact_revoked: 0,
        ambiguous_tie: 0,
        out_of_stock_no_alternative: 0,
        objection_requires_fact: 0,
      },
      firstSeen: '2026-07-01T09:00:00.000Z',
      lastSeen: '2026-07-03T10:00:00.000Z',
      singleton: false,
    });
    expect(second.shareOfGaps).toBe(0.2);
    expect(second.singleton).toBe(true);
    expect(third.firstSeen).toBe('2026-07-04T23:59:00.000Z');
    expect(third.lastSeen).toBe('2026-07-04T23:59:00.000Z');
    expect(metrics.clusterVolumes.reduce((acc, c) => acc + c.gapCount, 0)).toBe(5);
    expect(metrics.clusterVolumes.reduce((acc, c) => acc + c.shareOfGaps, 0)).toBeCloseTo(1, 12);
  });

  it('refuses to report a gap rate when there are no runs to divide by', () => {
    const empty = computeGapMetrics({ gaps: [], clusters: [], totalBotRuns: 0 });
    expect(empty.gapRate).toBeNull();
    expect(empty.totalGaps).toBe(0);
    expect(empty.daily).toEqual([]);
    expect(empty.firstSeen).toBeNull();
    expect(empty.lastSeen).toBeNull();
  });

  it('ignores member ids that are not in the corpus rather than counting phantoms', () => {
    const withGhost = computeGapMetrics({
      gaps: GAPS,
      clusters: [cluster('cls_x', 'ghosts', ['gap_a', 'gap_missing'])],
      totalBotRuns: 20,
    });
    expect(withGhost.clusterVolumes[0].gapCount).toBe(1);
    expect(withGhost.clusteredGapCount).toBe(1);
  });

  it('is order independent', () => {
    const reversed = computeGapMetrics({
      gaps: [...GAPS].reverse(),
      clusters: CLUSTERS,
      totalBotRuns: 20,
    });
    expect(reversed).toEqual(metrics);
  });

  /**
   * The honesty boundary, asserted structurally: these are the ONLY metrics the engine emits.
   * No revenue at risk, no recovered sales, no confidence score — those cannot be computed from
   * a corpus of chat failures, so they do not exist here.
   */
  it('emits no fabricated business or confidence metric', () => {
    expect(Object.keys(metrics).sort()).toEqual([
      'clusterVolumes',
      'clusteredGapCount',
      'daily',
      'firstSeen',
      'gapRate',
      'gapsByReasonCode',
      'lastSeen',
      'singletonClusterCount',
      'totalBotRuns',
      'totalGaps',
    ]);
    expect(JSON.stringify(metrics)).not.toMatch(
      /revenue|recovered|estimat|confidence|forecast|projected|probability/i
    );
  });
});

describe('metric helpers', () => {
  it('utcDay is UTC, not local', () => {
    expect(utcDay(iso('2026-07-04T23:59:00.000Z'))).toBe('2026-07-04');
    expect(utcDay(iso('2026-07-05T00:00:00.000Z'))).toBe('2026-07-05');
  });

  it('dailySeries over the real corpus spans first to last gap with no holes', () => {
    const series = dailySeries(CORPUS);
    expect(series[0].date).toBe(utcDay(CORPUS.reduce((a, b) => (a.createdAt < b.createdAt ? a : b)).createdAt));
    expect(series[series.length - 1].date).toBe(
      utcDay(CORPUS.reduce((a, b) => (a.createdAt > b.createdAt ? a : b)).createdAt)
    );
    for (let i = 1; i < series.length; i++) {
      const previous = Date.parse(`${series[i - 1].date}T00:00:00.000Z`);
      expect(Date.parse(`${series[i].date}T00:00:00.000Z`) - previous).toBe(86_400_000);
    }
    expect(series.reduce((acc, d) => acc + d.count, 0)).toBe(CORPUS.length);
  });

  it('gapsByReasonCode over the real corpus sums to the corpus size', () => {
    const counts = gapsByReasonCode(CORPUS);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(CORPUS.length);
  });
});
