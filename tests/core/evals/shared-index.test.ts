/**
 * Regression test for the worst failure this system can have: the gate PASSING something it
 * never tested.
 *
 * `runEval` takes one `options` object and applies it to both variants. If a caller supplies
 * a pre-built search index — the base version's, which is the natural one to have on hand —
 * the candidate retrieves against the BASE corpus, so any article the patch ADDS is
 * invisible during candidate evaluation. Every scenario looks "unchanged", the summary
 * reports no regressions, and that clean result is exactly what unlocks approval and
 * promotion.
 *
 * This shipped. The fix is that `runEval` discards a shared index outright rather than
 * documenting the hazard, so the mistake is no longer expressible.
 */

import { describe, expect, it } from 'vitest';

import { runEval } from '@/core/evals';
import { buildSearchIndex } from '@/core/runtime';
import { canonicalHash } from '@/core/hash';
import { evalRunId, iso, suiteVersionId } from '@/core/ids';
import { ACTOR_IDS, buildSeed } from '@/core/seed';
import type { EvalSuiteVersion, KbArticle, Scenario } from '@/core/types';

const AT = iso('2026-07-30T12:00:00.000Z');

describe('runEval never evaluates a candidate through another version’s index', () => {
  const seed = buildSeed();
  const base = seed.manifest;

  /**
   * A candidate that adds an article the base does not have. This mirrors the real patch
   * flow, where the whole point of the change is a NEW article.
   */
  const addedArticle: KbArticle = {
    ...base.articles[0]!,
    id: 'art.candidate_only' as KbArticle['id'],
    title: 'Sasquatch sighting policy',
    topic: 'sasquatch',
    keywords: ['sasquatch', 'bigfoot', 'cryptid'],
  };
  const candidate = { ...base, articles: [...base.articles, addedArticle] };

  const scenario: Scenario = {
    id: 'scn.candidate_only' as Scenario['id'],
    name: 'retrieves an article that exists only in the candidate',
    playbookId: null,
    shopperUtterances: ['whats your sasquatch bigfoot cryptid policy'],
    initialSlots: {},
    assertions: [{ scope: 'final', assertion: { kind: 'must_cite_article', articleId: addedArticle.id } }],
    origin: 'seed',
  };

  const suiteVersion: EvalSuiteVersion = {
    id: suiteVersionId('sver.shared_index'),
    suiteId: seed.suite.id,
    workspaceId: seed.workspace.id,
    revision: 1,
    scenarios: [scenario],
    contentHash: canonicalHash([scenario]),
    createdAt: AT,
  };

  const run = (options?: Parameters<typeof runEval>[0]['options']) =>
    runEval({
      id: evalRunId('evr.shared_index'),
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      base: { versionId: seed.version.id, manifest: base, overlay: seed.overlay },
      candidate: {
        versionId: 'ver.candidate' as (typeof seed.version)['id'],
        manifest: candidate,
        overlay: seed.overlay,
      },
      suiteVersion,
      createdAt: AT,
      options,
    });

  it('finds the candidate-only article when no index is supplied', () => {
    const result = run();
    const candidateResult = result.results.find((r) => r.variant === 'candidate')!;
    expect(candidateResult.frames.at(-1)!.retrieval.selectedArticleId).toBe(addedArticle.id);
  });

  it('still finds it when a caller passes the BASE index — the index must be ignored', () => {
    // Before the fix this produced an identical base/candidate result: the candidate could
    // not see its own new article, so the scenario "did not change" and nothing regressed.
    const result = run({ index: buildSearchIndex(base) });
    const candidateResult = result.results.find((r) => r.variant === 'candidate')!;
    expect(candidateResult.frames.at(-1)!.retrieval.selectedArticleId).toBe(addedArticle.id);
  });

  it('reports the scenario as FIXED rather than silently unchanged', () => {
    // The honest summary: it failed on base (no such article) and passes on the candidate.
    const result = run({ index: buildSearchIndex(base) });
    expect(result.summary.fixedScenarioIds).toContain(scenario.id);
    expect(result.summary.unchangedFailScenarioIds).not.toContain(scenario.id);
    expect(result.summary.regressedScenarioIds).toEqual([]);
  });

  it('produces the same summary whether or not a stale index is supplied', () => {
    // The strongest statement of the invariant: a caller cannot change the VERDICT by
    // handing in an index, correct or otherwise.
    expect(canonicalHash(run().summary)).toBe(canonicalHash(run({ index: buildSearchIndex(base) }).summary));
  });
});

void ACTOR_IDS;
