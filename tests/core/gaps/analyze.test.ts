/**
 * An AnalysisRun is frozen evidence: what was clustered, by which algorithm, under which config.
 *
 * The load-bearing test is the last one — re-clustering after a fifteenth shopper asks the same
 * question produces a NEW run, and leaves the previous run and its clusters byte-identical. A
 * patch approved against yesterday's cluster must still be able to show what it was approved
 * against.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { DEFAULT_GAP_ANALYSIS_CONFIG, GAP_ALGORITHM_VERSION } from '@/core/gaps/config';
import { runAnalysis } from '@/core/gaps/analyze';
import { botId, workspaceId } from '@/core/ids';
import { BOT, CORPUS, FIXED_CLOCK, INTERNATIONAL_GAPS, WS, makeGap, shuffle, testIds } from './fixtures';

const CONFIG = DEFAULT_GAP_ANALYSIS_CONFIG;

describe('runAnalysis', () => {
  it('records explicit, sorted membership plus the algorithm and config it ran under', () => {
    const { run, clusters } = runAnalysis(CORPUS, CONFIG, testIds(), FIXED_CLOCK);
    expect(run.includedGapIds).toEqual([...CORPUS.map((g) => g.id)].sort());
    expect(run.includedGapIds).toHaveLength(CORPUS.length);
    expect(run.algorithmVersion).toBe(GAP_ALGORITHM_VERSION);
    expect(run.configHash).toBe(canonicalHash(CONFIG));
    expect(run.workspaceId).toBe(WS);
    expect(run.botId).toBe(BOT);
    expect(run.createdAt).toBe('2026-07-30T17:00:00.000Z');
    for (const cluster of clusters) {
      expect(cluster.analysisRunId).toBe(run.id);
      expect(cluster.workspaceId).toBe(WS);
      expect(cluster.status).toBe('open');
      for (const member of cluster.memberGapIds) {
        expect(run.includedGapIds).toContain(member);
      }
    }
  });

  it('changes configHash when a knob changes, so two runs can be told apart', () => {
    const a = runAnalysis(CORPUS, CONFIG, testIds(), FIXED_CLOCK);
    const b = runAnalysis(
      CORPUS,
      { ...CONFIG, similarityThreshold: 0.5 },
      testIds(),
      FIXED_CLOCK
    );
    expect(b.run.configHash).not.toBe(a.run.configHash);
  });

  it('is deterministic and input-order independent, ids included', () => {
    const baseline = runAnalysis(CORPUS, CONFIG, testIds(), FIXED_CLOCK);
    for (const seed of [5, 55, 555]) {
      const other = runAnalysis(shuffle(CORPUS, seed), CONFIG, testIds(), FIXED_CLOCK);
      expect(canonicalHash(other)).toBe(canonicalHash(baseline));
    }
  });

  it('takes time and identity only from the injected clock and id factory', () => {
    const later = runAnalysis(CORPUS, CONFIG, testIds(100), () => Date.UTC(2026, 7, 1, 8, 30));
    expect(later.run.createdAt).toBe('2026-08-01T08:30:00.000Z');
    expect(later.run.id).toBe('ana_0101');
  });

  it('needs an explicit scope for an empty corpus rather than guessing one', () => {
    expect(() => runAnalysis([], CONFIG, testIds(), FIXED_CLOCK)).toThrow(/workspaceId/);
    const { run, clusters } = runAnalysis([], CONFIG, testIds(), FIXED_CLOCK, {
      workspaceId: workspaceId('ws_empty'),
      botId: botId('bot_empty'),
    });
    expect(run.includedGapIds).toEqual([]);
    expect(clusters).toEqual([]);
  });
});

describe('re-clustering never mutates history', () => {
  it('creates a NEW run and leaves the prior run and clusters byte-identical', () => {
    const ids = testIds();
    const before = runAnalysis(CORPUS, CONFIG, ids, FIXED_CLOCK);
    const frozenRun = canonicalHash(before.run);
    const frozenClusters = canonicalHash(before.clusters);
    const frozenMembership = [...before.run.includedGapIds];

    // A fifteenth shopper asks the same question in yet another way.
    const fifteenth = makeGap({
      id: 'gap_intl_15',
      question: 'quick one — do you ship to sweden?',
      reasonCode: 'missing_required_fact',
    });
    const after = runAnalysis([...CORPUS, fifteenth], CONFIG, ids, FIXED_CLOCK);

    expect(after.run.id).not.toBe(before.run.id);
    expect(after.run.includedGapIds).toContain(fifteenth.id);
    expect(before.run.includedGapIds).not.toContain(fifteenth.id);

    // The earlier run is untouched, field for field and byte for byte.
    expect(canonicalHash(before.run)).toBe(frozenRun);
    expect(canonicalHash(before.clusters)).toBe(frozenClusters);
    expect(before.run.includedGapIds).toEqual(frozenMembership);

    // Fresh cluster ids: an insert-only store must never see a collision with frozen history.
    const beforeIds = new Set(before.clusters.map((c) => c.id));
    for (const cluster of after.clusters) expect(beforeIds.has(cluster.id)).toBe(false);
    for (const cluster of after.clusters) expect(cluster.analysisRunId).toBe(after.run.id);

    // And the new gap did join the pattern it belongs to.
    const grown = after.clusters.find((c) => c.memberGapIds.includes(fifteenth.id))!;
    expect(grown.memberGapIds).toHaveLength(15);
    expect(grown.memberGapIds).toContain(INTERNATIONAL_GAPS[0].id);
  });

  it('does not mutate the gaps it was handed', () => {
    const snapshot = canonicalHash(CORPUS);
    runAnalysis(CORPUS, CONFIG, testIds(), FIXED_CLOCK);
    expect(canonicalHash(CORPUS)).toBe(snapshot);
  });
});
