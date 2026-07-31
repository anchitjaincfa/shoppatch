/**
 * The structural safety guarantee: an article whose required facts do not resolve cannot
 * produce a rendered policy claim. Not "should not" — cannot: the renderer has no operation
 * that emits a fact segment without a FactSnapshot, and the decision policy abstains before it
 * would ever call one.
 */

import { describe, expect, it } from 'vitest';
import { contentHash } from '@/core/ids';
import { runTurn } from '@/core/runtime';
import { assertFrameSound } from './grounding';
import {
  ARTICLE_IDS,
  FACTS,
  FACT_IDS,
  FACT_KEYS,
  emptyOverlay,
  makeInput,
  makeManifest,
} from './fixtures';

describe('fact resolution and abstention', () => {
  it('abstains instead of answering when a required fact is missing', () => {
    const manifest = makeManifest();
    const { frame } = runTurn(makeInput('how long is the warranty', { manifest }));

    // Retrieval found the article — this is not a retrieval failure.
    expect(frame.retrieval.candidates[0].articleId).toBe(ARTICLE_IDS.warranty);
    expect(frame.retrieval.candidates[0].eligibility).toBe('unresolvable_facts');

    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('missing_required_fact');
    expect(frame.actions).toEqual([{ kind: 'abstention', reason: 'missing_required_fact' }]);
    expect(frame.acts).toEqual(['abstained']);

    // The trace names the exact unresolved binding.
    expect(frame.retrieval.factResolutions).toHaveLength(1);
    expect(frame.retrieval.factResolutions[0].key).toBe(FACT_KEYS.warrantyLength);
    expect(frame.retrieval.factResolutions[0].failure).toBe('missing');
    expect(frame.retrieval.factResolutions[0].resolved).toBeNull();

    // No policy claim of any kind was rendered, and no citation was fabricated.
    expect(frame.segments.every((s) => s.source.kind === 'copy')).toBe(true);
    expect(frame.renderedText).toBe(
      "I can't confirm that detail from our approved information, so I won't guess."
    );
    assertFrameSound(frame, manifest);
  });

  it('abstains when a fact is revoked, even though the article and binding still exist', () => {
    const manifest = makeManifest();
    const query = 'do you ship internationally';

    // Same manifest, same message: the ONLY difference is the live overlay.
    const before = runTurn(makeInput(query, { manifest }));
    expect(before.frame.outcome).toBe('respond');
    expect(before.frame.renderedText).toContain('United States, Canada and the United Kingdom');

    const after = runTurn(
      makeInput(query, {
        manifest,
        overlay: emptyOverlay([FACT_IDS.shippingInternational]),
      })
    );
    expect(after.frame.outcome).toBe('abstain');
    expect(after.frame.reasonCode).toBe('fact_revoked');
    expect(after.frame.actions).toEqual([{ kind: 'abstention', reason: 'fact_revoked' }]);
    expect(after.frame.retrieval.factResolutions[0].failure).toBe('revoked');
    expect(after.frame.renderedText).not.toContain('United States');
    // The article is still retrievable and still bound — revocation is the only change.
    expect(after.frame.retrieval.candidates[0].articleId).toBe(ARTICLE_IDS.shipping);
    expect(manifest.articles.find((a) => a.id === ARTICLE_IDS.shipping)?.factBindings).toBeDefined();
    assertFrameSound(after.frame, manifest);
  });

  it('abstains when a pinned valueHash no longer describes its own value', () => {
    const tampered = makeManifest({
      facts: FACTS.map((f) =>
        f.factId === FACT_IDS.returnsWindow
          ? { ...f, value: { type: 'window' as const, days: 3650 }, valueHash: contentHash('stale') }
          : f
      ),
    });
    const { frame } = runTurn(makeInput('what is your return policy', { manifest: tampered }));

    expect(frame.retrieval.factResolutions[0].failure).toBe('hash_mismatch');
    expect(frame.outcome).toBe('abstain');
    // CONTRACT NOTE: GapReasonCode has no 'hash_mismatch' member; an untrustworthy fact is
    // reported to the shopper-facing gap log as a missing one, with the detail kept in the trace.
    expect(frame.reasonCode).toBe('missing_required_fact');
    expect(frame.renderedText).not.toContain('3650');
  });

  it('resolves the highest revision when several snapshots share a key', () => {
    const manifest = makeManifest({
      facts: [
        ...FACTS,
        {
          factId: FACT_IDS.returnsWindow,
          key: FACT_KEYS.returnsWindow,
          revision: 1,
          value: { type: 'window', days: 14 },
          valueHash: contentHash('irrelevant'),
          provenance: FACTS[0].provenance,
        },
      ],
    });
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    expect(frame.renderedText).toContain('30 days');
    expect(frame.segments.find((s) => s.source.kind === 'fact')).toBeDefined();
  });

  it('abstains for every gap reason using approved fallback copy, never invented text', () => {
    const manifest = makeManifest();
    const cases = [
      { message: 'qqqq zzzz', reason: 'below_threshold' },
      { message: 'how long is the warranty', reason: 'missing_required_fact' },
    ] as const;

    for (const { message, reason } of cases) {
      const { frame } = runTurn(makeInput(message, { manifest }));
      expect(frame.reasonCode).toBe(reason);
      expect(frame.segments).toHaveLength(1);
      const source = frame.segments[0].source;
      expect(source.kind).toBe('copy');
      // The exact string came out of the approved copy registry.
      const approved = manifest.copy.find(
        (c) => source.kind === 'copy' && c.id === source.copyId
      );
      expect(approved?.text).toBe(frame.renderedText);
    }
  });
});
