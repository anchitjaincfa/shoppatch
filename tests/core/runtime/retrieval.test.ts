/**
 * Ranking properties: corpus-order independence, id tie-breaks, and the exact behaviour of the
 * two documented gates (answerThreshold, ambiguityMargin) at and around their boundaries.
 */

import { describe, expect, it } from 'vitest';
import { buildSearchIndex, runTurn, searchArticles } from '@/core/runtime';
import { articleId, iso } from '@/core/ids';
import type { BrainManifest, KbArticle } from '@/core/types';
import {
  ARTICLES,
  ARTICLE_IDS,
  RETRIEVAL,
  SLOTS,
  FACT_KEYS,
  TEMPLATE_IDS,
  WS,
  makeInput,
  makeManifest,
} from './fixtures';

/** Two articles with byte-identical searchable text — the hardest case for a stable ranking. */
function twin(id: string): KbArticle {
  return {
    id: articleId(id),
    workspaceId: WS,
    title: 'Gift wrapping and presentation',
    topic: 'returns',
    keywords: ['giftwrap', 'wrapping', 'presentation'],
    templateId: TEMPLATE_IDS.returns,
    factBindings: { [SLOTS.window]: FACT_KEYS.returnsWindow },
    createdAt: iso('2026-01-01T00:00:00.000Z'),
  };
}

const TWIN_A = twin('art.twin.a');
const TWIN_B = twin('art.twin.b');

describe('retrieval', () => {
  it('ranks independently of the order articles appear in the manifest', () => {
    const forward = makeManifest();
    const reversed = makeManifest({ articles: [...ARTICLES].reverse() });
    const shuffled = makeManifest({
      articles: [ARTICLES[2], ARTICLES[0], ARTICLES[4], ARTICLES[1], ARTICLES[3]],
    });

    for (const query of ['what is your return policy', 'how much is delivery', 'shipping abroad']) {
      const rank = (m: BrainManifest) =>
        searchArticles(buildSearchIndex(m), query, RETRIEVAL).map((s) => [s.articleId, s.score]);
      expect(rank(reversed)).toEqual(rank(forward));
      expect(rank(shuffled)).toEqual(rank(forward));
    }
  });

  it('breaks exact ties by articleId ascending, in either manifest order', () => {
    const query = 'gift wrapping';
    for (const articles of [
      [...ARTICLES, TWIN_A, TWIN_B],
      [...ARTICLES, TWIN_B, TWIN_A],
    ]) {
      const manifest = makeManifest({ articles });
      const scored = searchArticles(buildSearchIndex(manifest), query, RETRIEVAL);
      expect(scored[0].score).toBe(scored[1].score);
      expect(scored[0].articleId).toBe(TWIN_A.id);
      expect(scored[1].articleId).toBe(TWIN_B.id);
    }
  });

  it('reports topScore and secondScore as null — never a sentinel — when there is no candidate', () => {
    const { frame } = runTurn(makeInput('qqqq zzzz'));
    expect(frame.retrieval.candidates).toEqual([]);
    expect(frame.retrieval.topScore).toBeNull();
    expect(frame.retrieval.secondScore).toBeNull();
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('below_threshold');
  });

  it('reports secondScore as null when exactly one article matched', () => {
    const { frame } = runTurn(makeInput('do you ship internationally'));
    expect(frame.retrieval.candidates).toHaveLength(1);
    expect(frame.retrieval.topScore).not.toBeNull();
    expect(frame.retrieval.secondScore).toBeNull();
  });

  it('answers at exactly the threshold and abstains just below it', () => {
    const query = 'what is your return policy';
    const base = makeManifest();
    const top = searchArticles(buildSearchIndex(base), query, RETRIEVAL)[0];

    // Documented branch: `topScore >= answerThreshold` answers.
    const atThreshold = makeManifest({ retrieval: { ...RETRIEVAL, answerThreshold: top.score } });
    const at = runTurn(makeInput(query, { manifest: atThreshold }));
    expect(at.frame.outcome).toBe('respond');
    expect(at.frame.reasonCode).toBe('answered_from_article');
    expect(at.frame.retrieval.selectedArticleId).toBe(ARTICLE_IDS.returns);

    const justAbove = makeManifest({
      retrieval: { ...RETRIEVAL, answerThreshold: top.score + 1e-12 },
    });
    const above = runTurn(makeInput(query, { manifest: justAbove }));
    expect(above.frame.outcome).toBe('abstain');
    expect(above.frame.reasonCode).toBe('below_threshold');
    expect(above.frame.retrieval.selectedArticleId).toBeNull();
    // The candidate is still in the trace, labelled with why it was unusable.
    expect(above.frame.retrieval.candidates[0].eligibility).toBe('below_threshold');
  });

  it('answers at exactly the ambiguity margin and abstains just above it', () => {
    const query = 'how much is delivery';
    const scored = searchArticles(buildSearchIndex(makeManifest()), query, RETRIEVAL);
    expect(scored.length).toBeGreaterThan(1);
    const gap = scored[0].score - scored[1].score;

    // Documented branch: `topScore - secondScore < ambiguityMargin` abstains.
    const atMargin = runTurn(
      makeInput(query, {
        manifest: makeManifest({ retrieval: { ...RETRIEVAL, ambiguityMargin: gap } }),
      })
    );
    expect(atMargin.frame.outcome).toBe('respond');

    const overMargin = runTurn(
      makeInput(query, {
        manifest: makeManifest({ retrieval: { ...RETRIEVAL, ambiguityMargin: gap + 1e-12 } }),
      })
    );
    expect(overMargin.frame.outcome).toBe('abstain');
    expect(overMargin.frame.reasonCode).toBe('ambiguous_tie');
    expect(overMargin.frame.retrieval.candidates.slice(0, 2).map((c) => c.eligibility)).toEqual([
      'ambiguous',
      'ambiguous',
    ]);
  });

  it('abstains on a dead heat rather than picking one of two equal articles', () => {
    const manifest = makeManifest({ articles: [...ARTICLES, TWIN_B, TWIN_A] });
    const { frame } = runTurn(makeInput('gift wrapping', { manifest }));
    expect(frame.retrieval.topScore).toBe(frame.retrieval.secondScore);
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('ambiguous_tie');
  });

  it('indexes template copy literals, not just title and keywords', () => {
    const index = buildSearchIndex(makeManifest());
    const doc = index.documents.find((d) => d.articleId === ARTICLE_IDS.returns);
    // 'unworn' appears only in the approved copy of the bound template.
    expect(doc?.text).toContain('unworn item within');
    expect(searchArticles(index, 'unworn', RETRIEVAL)[0].articleId).toBe(ARTICLE_IDS.returns);
  });

  it('never indexes fact values, so ranking cannot shift when a merchant edits a fact', () => {
    const index = buildSearchIndex(makeManifest());
    expect(searchArticles(index, '30 days', RETRIEVAL)).toEqual([]);
  });
});
