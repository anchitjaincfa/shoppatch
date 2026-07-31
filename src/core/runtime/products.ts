/**
 * Deterministic product matching over pinned ProductSnapshots.
 *
 * Two different notions of "matches" are kept apart on purpose, because the difference is what
 * makes an alternative honest:
 *
 *   KNOWN SLOTS       — every playbook slot the shopper has actually answered. A product
 *                       satisfying all of them is an EXACT match.
 *   DECLARED CONSTRAINTS — `requireSlotsBeforeRecommend`, the subset the merchant declared
 *                       must be satisfied before recommending anything (fit, not taste).
 *
 * When the exact match is out of stock, an alternative is only offered if it still satisfies
 * every DECLARED CONSTRAINT. So the shopper may be offered a different colourway, never a
 * different size. `stockQtyAtDecision` is recorded on the action, so the claim "this was in
 * stock when I said so" is evidence rather than a promise.
 */

import type { Playbook, ProductCandidate, ProductSnapshot, SlotName } from '@/core/types';
import { foldTokens, tokenize, tokenizeAll } from './tokenize';
import { compareIds } from './retrieval';

export interface ProductMatch {
  candidates: ProductCandidate[];
  /** Exact match that is in stock. */
  recommended: ProductSnapshot | null;
  /** Exact match that is out of stock (mutually exclusive with `recommended`). */
  outOfStockExact: ProductSnapshot | null;
  /** In-stock product satisfying every declared constraint, offered when the exact is out. */
  alternative: ProductSnapshot | null;
}

interface Scored {
  product: ProductSnapshot;
  score: number;
  satisfiesKnown: boolean;
  satisfiesConstraints: boolean;
  mismatch: string | null;
}

export function matchProducts(input: {
  products: readonly ProductSnapshot[];
  playbook: Playbook;
  slots: Record<SlotName, string>;
  /** The shopper message, used only for keyword relevance — never for constraints. */
  query: string;
}): ProductMatch {
  const declared = new Set<SlotName>(input.playbook.requireSlotsBeforeRecommend);
  const knownSlots = input.playbook.requiredSlots
    .map((s) => s.name)
    .filter((name) => typeof input.slots[name] === 'string' && input.slots[name].length > 0)
    .sort(compareIds);
  const constraintSlots = knownSlots.filter((name) => declared.has(name));
  const queryTerms = new Set(tokenize(input.query));

  const scored: Scored[] = [...input.products]
    .sort((a, b) => compareIds(a.id, b.id))
    .map((product) => {
      const knownMismatch = firstMismatch(product, knownSlots, input.slots);
      const constraintMismatch = firstMismatch(product, constraintSlots, input.slots);
      const satisfied = knownSlots.length - countMismatches(product, knownSlots, input.slots);
      return {
        product,
        score: satisfied + keywordOverlap(product, queryTerms),
        satisfiesKnown: knownMismatch === null,
        satisfiesConstraints: constraintMismatch === null,
        mismatch: knownMismatch,
      };
    })
    // Best first; ties by productId ascending, so ranking never depends on catalog order.
    .sort((a, b) => b.score - a.score || compareIds(a.product.id, b.product.id));

  const exact = scored.find((s) => s.satisfiesKnown) ?? null;
  const recommended = exact && exact.product.stockQty > 0 ? exact.product : null;
  const outOfStockExact = exact && exact.product.stockQty <= 0 ? exact.product : null;
  const alternative =
    outOfStockExact === null
      ? null
      : (scored.find(
          (s) =>
            s.satisfiesConstraints &&
            s.product.stockQty > 0 &&
            s.product.id !== outOfStockExact.id
        )?.product ?? null);

  const candidates: ProductCandidate[] = scored.map((s) => ({
    productId: s.product.id,
    score: s.score,
    role:
      s.product.id === recommended?.id
        ? 'recommended'
        : s.product.id === alternative?.id
          ? 'alternative'
          : 'considered',
    rejectedBecause: rejection(s, recommended, alternative),
    stockQtyAtDecision: s.product.stockQty,
  }));

  return { candidates, recommended, outOfStockExact, alternative };
}

function rejection(
  s: Scored,
  recommended: ProductSnapshot | null,
  alternative: ProductSnapshot | null
): string | null {
  if (s.product.id === recommended?.id || s.product.id === alternative?.id) return null;
  if (s.mismatch) return s.mismatch;
  if (s.product.stockQty <= 0) return 'out of stock';
  return 'lower ranked than the selected product';
}

/**
 * Attribute lookup for a slot.
 *
 * Catalogs describe a per-variant attribute two ways, and both are unambiguous, so both are
 * supported: a single value (`size: '11'`) or the set a single row covers
 * (`sizes: '10|10.5|11'`). The plural key is tried after the exact one, and set members are
 * split on '|' or ','. Anything else is a mismatch — there is no fuzzy matching here.
 */
function attributeValues(product: ProductSnapshot, slot: SlotName): string[] | null {
  const key = slot as unknown as string;
  const raw = product.attributes[key] ?? product.attributes[`${key}s`];
  if (raw === undefined) return null;
  return raw
    .split(/[|,]/)
    .map((part) => normalize(part))
    .filter((part) => part.length > 0);
}

function satisfies(product: ProductSnapshot, slot: SlotName, wanted: string): boolean {
  const actual = attributeValues(product, slot);
  return actual !== null && actual.includes(normalize(wanted));
}

function firstMismatch(
  product: ProductSnapshot,
  slots: readonly SlotName[],
  values: Record<SlotName, string>
): string | null {
  for (const slot of slots) {
    const wanted = values[slot];
    const actual = attributeValues(product, slot);
    if (actual === null) return `has no '${slot}' attribute to compare with '${wanted}'`;
    if (!actual.includes(normalize(wanted))) {
      return actual.length > 1
        ? `${slot} does not include '${wanted}'`
        : `${slot} is '${actual[0]}', not '${wanted}'`;
    }
  }
  return null;
}

function countMismatches(
  product: ProductSnapshot,
  slots: readonly SlotName[],
  values: Record<SlotName, string>
): number {
  let n = 0;
  for (const slot of slots) if (!satisfies(product, slot, values[slot])) n += 1;
  return n;
}

function keywordOverlap(product: ProductSnapshot, queryTerms: ReadonlySet<string>): number {
  const terms = new Set<string>([
    ...tokenize(product.title),
    ...product.keywords.flatMap((k) => tokenizeAll(k)),
  ]);
  let n = 0;
  for (const term of terms) if (queryTerms.has(term)) n += 1;
  return n;
}

function normalize(value: string): string {
  return foldTokens(tokenizeAll(value)).join(' ');
}
