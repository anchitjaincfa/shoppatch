/**
 * The one and only tokenizer.
 *
 * Every module that looks at text (retrieval, slot extraction, intent cues, guardrail term
 * matching) goes through here, so "the bot matched this term" means exactly one thing and is
 * reproducible byte-for-byte in Node and the browser.
 *
 * Pipeline: NFKC normalize -> split on non letter/number -> lowercase -> optionally drop a
 * small closed stopword list.
 *
 * Deliberately Unicode-aware (\p{L}\p{N}) rather than /[a-z0-9]/ so that accented product
 * names survive tokenization instead of silently vanishing.
 */

/**
 * Small, closed, code-owned stopword list. Kept tiny on purpose: every word removed here is a
 * word the merchant can never make matchable, so the list contains only function words that
 * carry no retrieval signal. Note the deliberate absences: 'us', 'uk', 'no' and 'not' are NOT
 * stopwords because they are legitimate slot cues/values.
 */
export const STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'be',
  'been',
  'by',
  'do',
  'does',
  'for',
  'from',
  'has',
  'have',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'me',
  'my',
  'of',
  'on',
  'or',
  'that',
  'the',
  'their',
  'them',
  'there',
  'these',
  'they',
  'this',
  'to',
  'was',
  'were',
  'will',
  'with',
  'you',
  'your',
]);

const SPLITTER = /[^\p{L}\p{N}]+/u;

/** All tokens, stopwords included. Used where every literal word matters (cues, values). */
export function tokenizeAll(text: string): string[] {
  return text
    .normalize('NFKC')
    .split(SPLITTER)
    .filter((t) => t.length > 0)
    .map((t) => t.toLowerCase());
}

/** Retrieval tokens: stopwords removed. */
export function tokenize(text: string): string[] {
  return tokenizeAll(text).filter((t) => !STOPWORDS.has(t));
}

/**
 * Minimal, deliberately dumb plural fold: drop a trailing 's' from words of four letters or
 * more. It exists so that a merchant's closed vocabulary value 'trail' still recognizes
 * "mostly on trails" — recognizing a declared term, not inferring meaning.
 *
 * Applied ONLY to term/cue/vocabulary matching, never to retrieval scoring. BM25 scores are
 * compared against thresholds pinned inside an immutable manifest, so silently restemming the
 * index would retune every deployed brain without changing its hash.
 */
export function foldToken(token: string): string {
  return token.length >= 4 && token.endsWith('s') ? token.slice(0, -1) : token;
}

export function foldTokens(tokens: readonly string[]): string[] {
  return tokens.map(foldToken);
}

/**
 * Normalized phrase form: single-spaced, lowercased, punctuation-free, with sentinel spaces at
 * both ends so `includes(' term ')` is a whole-word (or whole-phrase) test rather than a
 * substring test. 'card' must not match 'discard'.
 */
export function phrase(text: string): string {
  return ` ${foldTokens(tokenizeAll(text)).join(' ')} `;
}

/** Whole-word / whole-phrase containment. `term` may itself be multi-word ('speak to a human'). */
export function containsTerm(haystackPhrase: string, term: string): boolean {
  const needle = foldTokens(tokenizeAll(term)).join(' ');
  if (needle.length === 0) return false;
  return haystackPhrase.includes(` ${needle} `);
}

/** Distinct terms from `terms` that occur in `text`, returned sorted for determinism. */
export function matchTerms(text: string, terms: readonly string[]): string[] {
  const hay = phrase(text);
  const hits = new Set<string>();
  for (const term of terms) {
    if (containsTerm(hay, term)) hits.add(term);
  }
  return [...hits].sort();
}
