/**
 * THE FROZEN TEXT-MATCHING RULE.
 *
 * Every text assertion in the harness goes through this module and nothing else. The reason is
 * blunt: the same eval suite is executed by the browser runner (IndexedDB demo) and by the
 * server runner, and if those two disagreed about whether "We ship to the U.S." mentions
 * "us", then "tested before it ships" would be a slogan rather than a fact. One rule,
 * implemented once, used everywhere.
 *
 * The rule, in order:
 *
 *   1. NFKC normalize      — 'ﬁ' → 'fi', '１０' → '10', NBSP → ' '. Cosmetically different
 *                            inputs become the same input.
 *   2. lowercase           — `toLowerCase`, NEVER `toLocaleLowerCase`. Locale-sensitive casing
 *                            makes the Turkish 'I' fold differently depending on where the
 *                            runner happens to be running, which would be a reproducibility bug
 *                            that only appears for some users. Likewise `localeCompare` appears
 *                            nowhere in this file or in the evaluator.
 *   3. punctuation runs    → a single space. A run of any characters that are neither letters
 *                            nor numbers collapses to one space, so '30-day', '30 day' and
 *                            '30, day' all normalize identically.
 *   4. collapse whitespace → a single space.
 *   5. trim.
 *
 * Matching is then WHOLE-WORD, not substring: 'ship' must not match 'relationship'. This is
 * implemented by padding both haystack and needle with spaces and testing containment — the
 * needle may itself be multi-word ('30 days'), in which case it is a whole-phrase test.
 *
 * DELIBERATE DIFFERENCE FROM core/runtime/tokenize.ts: the runtime tokenizer applies a plural
 * fold ('trails' → 'trail') and drops stopwords, because it is doing fuzzy retrieval against a
 * merchant's declared vocabulary. An assertion is a claim about what the bot said. It gets no
 * fuzz at all: an assertion for 'day' does not pass because the bot said 'days'. Suite authors
 * write what they mean.
 */

/** Anything that is neither a letter nor a number is punctuation for our purposes. */
const PUNCTUATION_RUN = /[^\p{L}\p{N}\s]+/gu;
const WHITESPACE_RUN = /\s+/gu;

/** The frozen normalization. Total, pure, locale-independent, dependency-free. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(PUNCTUATION_RUN, ' ')
    .replace(WHITESPACE_RUN, ' ')
    .trim();
}

/**
 * Normalized text padded with sentinel spaces, so `includes(' term ')` is a whole-word test.
 * Exported because the assertion evaluator locates *which segment* said a term, and must use
 * exactly this form to do it.
 */
export function normalizedPhrase(input: string): string {
  return ` ${normalizeText(input)} `;
}

/**
 * Whole-word (or whole-phrase) containment under the frozen rule.
 *
 * An empty or punctuation-only term never matches. That is deliberate: a suite that asserts
 * the bot mentioned '???' should fail loudly rather than pass vacuously on every output.
 */
export function containsTerm(haystack: string, term: string): boolean {
  const needle = normalizeText(term);
  if (needle.length === 0) return false;
  return normalizedPhrase(haystack).includes(` ${needle} `);
}

/** Terms from `terms` that occur in `haystack`, in the order the suite declared them. */
export function matchingTerms(haystack: string, terms: readonly string[]): string[] {
  const phrase = normalizedPhrase(haystack);
  return terms.filter((term) => {
    const needle = normalizeText(term);
    return needle.length > 0 && phrase.includes(` ${needle} `);
  });
}

/** Terms from `terms` that do NOT occur in `haystack`, in declaration order. */
export function missingTerms(haystack: string, terms: readonly string[]): string[] {
  const found = new Set(matchingTerms(haystack, terms));
  return terms.filter((term) => !found.has(term));
}

/** True iff every term occurs whole-word. Vacuously true for an empty list. */
export function containsAllTerms(haystack: string, terms: readonly string[]): boolean {
  return missingTerms(haystack, terms).length === 0;
}

/** True iff at least one term occurs whole-word. Vacuously false for an empty list. */
export function containsAnyTerm(haystack: string, terms: readonly string[]): boolean {
  return matchingTerms(haystack, terms).length > 0;
}
