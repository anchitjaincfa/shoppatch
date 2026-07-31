/**
 * The trusted renderer.
 *
 * Two things are proved here: the concatenation invariant (renderedText IS the segments), and
 * that every fact-sourced segment carries a citation pinning the exact factId, revision and
 * valueHash it was rendered from.
 */

import { describe, expect, it } from 'vitest';
import { copyId, templateSlot } from '@/core/ids';
import {
  RuntimeManifestError,
  formatFactValue,
  formatMoney,
  renderNodes,
  renderText,
  runTurn,
} from '@/core/runtime';
import type { FactValue } from '@/core/types';
import { COPY, COPY_IDS, FACTS, FACT_IDS, makeInput, makeManifest } from './fixtures';
import { assertGrounded } from './grounding';

const MESSAGES = [
  'what is your return policy',
  'do you ship internationally',
  'how much is delivery',
  'how long is the warranty',
  'can I get a discount code',
  'I am looking for running shoes',
  'can I speak to a human',
  'buying shoes online feels risky',
  'do you have the black trail shoe in size 11',
  'qqqq zzzz',
];

describe('trusted renderer', () => {
  it('renderedText always equals the concatenation of segments', () => {
    const manifest = makeManifest();
    for (const message of MESSAGES) {
      const { frame } = runTurn(makeInput(message, { manifest }));
      expect(frame.renderedText).toBe(frame.segments.map((s) => s.text).join(''));
      assertGrounded(frame, manifest);
    }
  });

  it('carries a citation with the right revision and valueHash on every fact segment', () => {
    const manifest = makeManifest();
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));

    const factSegments = frame.segments.filter((s) => s.source.kind === 'fact');
    expect(factSegments).toHaveLength(1);
    const source = factSegments[0].source;
    if (source.kind !== 'fact') throw new Error('unreachable');

    const pinned = FACTS.find((f) => f.factId === FACT_IDS.returnsWindow)!;
    expect(source.citation).toEqual({
      factId: pinned.factId,
      key: pinned.key,
      revision: pinned.revision,
      valueHash: pinned.valueHash,
    });
    expect(factSegments[0].text).toBe('30 days');

    // The action repeats the same citations, so the evidence travels with the claim.
    expect(frame.actions).toEqual([
      { kind: 'policy_answer', articleId: frame.retrieval.selectedArticleId, citations: [source.citation] },
    ]);
  });

  it('marks non-fact segments as copy, with text identical to the approved registry entry', () => {
    const manifest = makeManifest();
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    const copySegments = frame.segments.filter((s) => s.source.kind === 'copy');
    expect(copySegments).toHaveLength(2);
    expect(copySegments.map((s) => s.text)).toEqual([
      COPY.find((c) => c.id === COPY_IDS.returnsIntro)!.text,
      COPY.find((c) => c.id === COPY_IDS.returnsOutro)!.text,
    ]);
  });

  it('gives segments stable, positional ids within a turn', () => {
    const { frame } = runTurn(makeInput('what is your return policy'));
    expect(frame.segments.map((s) => s.id)).toEqual(['seg_0', 'seg_1', 'seg_2']);
  });

  it('refuses to render a copy node whose CopyId is not in the approved registry', () => {
    expect(() =>
      renderNodes([{ kind: 'copy', copyId: copyId('copy.does.not.exist') }], {
        copy: new Map(),
        facts: new Map(),
        products: new Map(),
      })
    ).toThrow(RuntimeManifestError);
  });

  it('refuses to render a fact node without a resolved snapshot', () => {
    expect(() =>
      renderNodes([{ kind: 'fact', slot: templateSlot('window') }], {
        copy: new Map(),
        facts: new Map(),
        products: new Map(),
      })
    ).toThrow(RuntimeManifestError);
  });

  it('renderText is the definition of the shopper-visible string', () => {
    expect(renderText([])).toBe('');
  });
});

describe('formatFactValue', () => {
  const cases: [FactValue, string][] = [
    [
      { type: 'countries', included: ['United States', 'Canada', 'the United Kingdom'], excluded: [] },
      'United States, Canada and the United Kingdom',
    ],
    [{ type: 'countries', included: ['Canada'], excluded: [] }, 'Canada'],
    [{ type: 'countries', included: ['Canada', 'Mexico'], excluded: [] }, 'Canada and Mexico'],
    [
      { type: 'countries', included: ['Canada'], excluded: ['Nunavut', 'Yukon'] },
      'Canada, excluding Nunavut and Yukon',
    ],
    [{ type: 'countries', included: [], excluded: [] }, 'no listed destinations'],
    [{ type: 'window', days: 30 }, '30 days'],
    [{ type: 'window', days: 1 }, '1 day'],
    [{ type: 'fee', amountCents: 1200, currency: 'USD' }, '$12.00'],
    [{ type: 'fee', amountCents: 0, currency: 'USD' }, '$0.00'],
    [
      { type: 'fee', amountCents: 1200, currency: 'USD', freeAboveCents: 7500 },
      '$12.00 (free over $75.00)',
    ],
    [{ type: 'fee', amountCents: 995, currency: 'GBP' }, '£9.95'],
    [{ type: 'fee', amountCents: 995, currency: 'JPY' }, '9.95 JPY'],
    [{ type: 'duration', minDays: 3, maxDays: 5 }, '3 to 5 days'],
    [{ type: 'duration', minDays: 2, maxDays: 2 }, '2 days'],
    [{ type: 'boolean', value: true }, 'yes'],
    [{ type: 'boolean', value: false }, 'no'],
    [{ type: 'text', value: 'store credit only' }, 'store credit only'],
  ];

  it.each(cases)('formats %j deterministically', (value, expected) => {
    expect(formatFactValue(value)).toBe(expected);
    // Locale- and clock-independent: same answer on a second call, always.
    expect(formatFactValue(value)).toBe(expected);
  });

  it('formats money without Intl, so Node and the browser cannot disagree', () => {
    expect(formatMoney(5, 'USD')).toBe('$0.05');
    expect(formatMoney(-1250, 'USD')).toBe('-$12.50');
    expect(formatMoney(100000, 'CAD')).toBe('CA$1000.00');
  });
});
