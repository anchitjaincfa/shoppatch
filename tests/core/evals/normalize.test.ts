/**
 * The frozen text rule.
 *
 * These tests exist because the browser runner and the server runner must never disagree about
 * whether a bot said something. Two properties carry that weight:
 *
 *   1. inputs that differ only COSMETICALLY normalize to the identical string, so a suite
 *      author's '30-day' matches the renderer's '30 day';
 *   2. matching is WHOLE-WORD, so 'ship' does not match 'relationship' and an assertion cannot
 *      pass on an accident of substring overlap.
 *
 * A source-level check also pins the locale ban: `toLocaleLowerCase` and `localeCompare` would
 * make the verdict depend on where the runner happens to execute.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  containsAllTerms,
  containsAnyTerm,
  containsTerm,
  matchingTerms,
  missingTerms,
  normalizeText,
  normalizedPhrase,
} from '@/core/evals/normalize';

describe('normalizeText', () => {
  const cases: [string, string, string][] = [
    ['lowercases', 'RETURNS Within 30 DAYS', 'returns within 30 days'],
    ['collapses punctuation runs to one space', 'returns... within -- 30 days!!!', 'returns within 30 days'],
    ['collapses whitespace runs', 'returns   within\t\t30\n\ndays', 'returns within 30 days'],
    ['trims', '   30 days   ', '30 days'],
    ['strips leading and trailing punctuation', '"30 days."', '30 days'],
    ['NFKC folds a ligature', 'we conﬁrm', 'we confirm'],
    ['NFKC folds fullwidth digits', '３０ days', '30 days'],
    ['NFKC folds a non-breaking space', '30 days', '30 days'],
    ['keeps numbers and letters only', 'U.S. & Canada (2026)', 'u s canada 2026'],
    ['is total on empty input', '', ''],
    ['is total on punctuation-only input', '!!! ??? ---', ''],
  ];

  for (const [name, input, expected] of cases) {
    it(name, () => {
      expect(normalizeText(input)).toBe(expected);
    });
  }

  it('is idempotent', () => {
    const once = normalizeText('  Returns —  within 30 DAYS!! ');
    expect(normalizeText(once)).toBe(once);
  });

  it('maps cosmetically different inputs to exactly the same string', () => {
    // Every one of these is a plausible way the same claim reaches the harness.
    const variants = [
      '30 days',
      '30 DAYS',
      '30-days',
      '  30   days  ',
      '30 days',
      '３０ days',
      '"30 days."',
    ];
    const normalized = new Set(variants.map(normalizeText));
    expect([...normalized]).toEqual(['30 days']);
  });

  it('does not depend on a locale-sensitive casing rule', () => {
    // The Turkish dotless-i is the classic trap: toLocaleLowerCase('tr') maps 'I' to 'ı'.
    expect(normalizeText('SHIPPING')).toBe('shipping');
    expect(normalizeText('SHIPPING').includes('ı')).toBe(false);
  });

  it('never calls a locale-sensitive API (source-level guard)', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../../../src/core/evals/normalize.ts', import.meta.url)),
      'utf8'
    );
    // Mentioned in the prose explaining the ban, so count only call sites.
    expect(source).not.toMatch(/\.toLocaleLowerCase\(/);
    expect(source).not.toMatch(/\.toLocaleUpperCase\(/);
    expect(source).not.toMatch(/\.localeCompare\(/);
  });
});

describe('whole-word matching', () => {
  it("'ship' does not match 'relationship'", () => {
    expect(containsTerm('We value the relationship with every shopper', 'ship')).toBe(false);
    expect(containsTerm('We ship to Canada', 'ship')).toBe(true);
  });

  it('does not match a prefix, suffix or infix', () => {
    expect(containsTerm('discard the card', 'card')).toBe(true); // the standalone word is there
    expect(containsTerm('please discard it', 'card')).toBe(false);
    expect(containsTerm('returnable', 'return')).toBe(false);
    expect(containsTerm('preordered', 'order')).toBe(false);
  });

  it('matches across punctuation, because punctuation became a space', () => {
    expect(containsTerm('You may return, unworn, within 30 days.', 'return')).toBe(true);
    expect(containsTerm('within 30-days', '30 days')).toBe(true);
  });

  it('matches a multi-word term as a whole phrase', () => {
    expect(containsTerm('You can return it within 30 days of delivery.', '30 days')).toBe(true);
    expect(containsTerm('30 business days', '30 days')).toBe(false);
  });

  it('applies NO plural fold — an assertion says exactly what it says', () => {
    // Deliberately different from core/runtime/tokenize.ts, which folds for fuzzy retrieval.
    expect(containsTerm('returns within 30 days', 'day')).toBe(false);
    expect(containsTerm('returns within 30 days', 'days')).toBe(true);
  });

  it('never matches an empty or punctuation-only term', () => {
    expect(containsTerm('anything at all', '')).toBe(false);
    expect(containsTerm('anything at all', '   ')).toBe(false);
    expect(containsTerm('anything at all', '???')).toBe(false);
  });

  it('pads the haystack so first and last words are matchable', () => {
    expect(normalizedPhrase('ship now')).toBe(' ship now ');
    expect(containsTerm('ship now', 'ship')).toBe(true);
    expect(containsTerm('ship now', 'now')).toBe(true);
  });
});

describe('term set helpers', () => {
  const text = 'We ship to Canada and Ireland within 30 days.';

  it('containsAllTerms requires every term', () => {
    expect(containsAllTerms(text, ['canada', 'ireland', '30 days'])).toBe(true);
    expect(containsAllTerms(text, ['canada', 'france'])).toBe(false);
  });

  it('containsAnyTerm requires one term', () => {
    expect(containsAnyTerm(text, ['france', 'ireland'])).toBe(true);
    expect(containsAnyTerm(text, ['france', 'spain'])).toBe(false);
  });

  it('is vacuously true / false on an empty list', () => {
    expect(containsAllTerms(text, [])).toBe(true);
    expect(containsAnyTerm(text, [])).toBe(false);
  });

  it('reports matching and missing terms in declaration order', () => {
    expect(matchingTerms(text, ['france', 'canada', 'ireland'])).toEqual(['canada', 'ireland']);
    expect(missingTerms(text, ['france', 'canada', 'spain'])).toEqual(['france', 'spain']);
  });

  it('treats a case- and punctuation-variant term as the same term', () => {
    expect(containsAllTerms(text, ['CANADA', 'Ireland!', '  30   days  '])).toBe(true);
  });
});
