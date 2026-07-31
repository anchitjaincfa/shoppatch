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

import type {
  ContentHash,
  Playbook,
  ProductCandidate,
  ProductSnapshot,
  SlotName,
} from '@/core/types';
import { canonicalHash } from '@/core/hash';
import { foldTokens, tokenize, tokenizeAll } from './tokenize';
import { compareIds } from './retrieval';
import { MAX_RENDERABLE_TEXT_LENGTH, SKU_PATTERN, screenProductText } from './claims';

export interface ProductMatch {
  candidates: ProductCandidate[];
  /** Exact match that is in stock. */
  recommended: ProductSnapshot | null;
  /** Exact match that is out of stock (mutually exclusive with `recommended`). */
  outOfStockExact: ProductSnapshot | null;
  /** In-stock product satisfying every declared constraint, offered when the exact is out. */
  alternative: ProductSnapshot | null;
}

/**
 * Which differences make a substitute DIShonest.
 *
 * Declared constraints ('never recommend without knowing size and surface') are about what the
 * shopper told us. Substitution invariants are a different question: which attributes of the
 * REQUESTED product a replacement must preserve even though the shopper never mentioned them.
 * A wide-fit shoe is not a substitute for a standard-fit one, whatever the shopper said.
 *
 * The frozen contract has nowhere to declare this, so it is a runtime input with a fail-closed
 * default: unless told otherwise, a substitute must match the requested product on EVERY
 * attribute except the declared constraints already enforced directly. That default refuses
 * most substitutions — which is the correct direction to be wrong in.
 */
export interface SubstitutionPolicy {
  /** Exactly the attributes a substitute must preserve. Anything else may differ. */
  matchAttributes?: readonly string[];
  /** Attributes a substitute may differ on, when `matchAttributes` is not given. */
  varyAttributes?: readonly string[];
}

interface Scored {
  product: ProductSnapshot;
  score: number;
  satisfiesKnown: boolean;
  satisfiesConstraints: boolean;
  mismatch: string | null;
  /** Non-null when the snapshot itself is untrustworthy or unrenderable. */
  unusable: string | null;
}

export function matchProducts(input: {
  products: readonly ProductSnapshot[];
  playbook: Playbook;
  slots: Record<SlotName, string>;
  /** The shopper message, used only for keyword relevance — never for constraints. */
  query: string;
  substitution?: SubstitutionPolicy;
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
      const unusable = productDefect(product);
      const knownMismatch = firstMismatch(product, knownSlots, input.slots);
      const constraintMismatch = firstMismatch(product, constraintSlots, input.slots);
      const satisfied = knownSlots.length - countMismatches(product, knownSlots, input.slots);
      return {
        product,
        score: satisfied + keywordOverlap(product, queryTerms),
        // A product that fails integrity or the display screen can never be selected, however
        // well it matches. Integrity is a precondition of relevance, not a tie-breaker.
        satisfiesKnown: unusable === null && knownMismatch === null,
        satisfiesConstraints: unusable === null && constraintMismatch === null,
        mismatch: knownMismatch,
        unusable,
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
            s.product.id !== outOfStockExact.id &&
            // ★ Checked against the REQUESTED product, before ranking has any say.
            preservesSubstitutionInvariants(
              outOfStockExact,
              s.product,
              constraintSlots,
              input.substitution ?? {}
            )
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
    rejectedBecause: rejection(s, recommended, alternative, outOfStockExact, constraintSlots, input.substitution ?? {}),
    stockQtyAtDecision: s.product.stockQty,
  }));

  return { candidates, recommended, outOfStockExact, alternative };
}

/**
 * True when `candidate` may stand in for `requested`.
 *
 * With `matchAttributes`: exactly those keys must agree. Without it: every attribute either
 * product declares must agree, except the declared constraint slots (already enforced directly
 * and more precisely, since those may be delimited sets) and anything explicitly allowed to vary.
 */
export function preservesSubstitutionInvariants(
  requested: ProductSnapshot,
  candidate: ProductSnapshot,
  constraintSlots: readonly SlotName[],
  policy: SubstitutionPolicy
): boolean {
  const agrees = (key: string) =>
    normalize(requested.attributes[key] ?? '') === normalize(candidate.attributes[key] ?? '');

  if (policy.matchAttributes) return policy.matchAttributes.every(agrees);

  const exempt = new Set<string>((policy.varyAttributes ?? []).map(String));
  for (const slot of constraintSlots) {
    exempt.add(String(slot));
    exempt.add(`${String(slot)}s`);
  }
  const keys = new Set([
    ...Object.keys(requested.attributes),
    ...Object.keys(candidate.attributes),
  ]);
  return [...keys].filter((key) => !exempt.has(key)).every(agrees);
}

function rejection(
  s: Scored,
  recommended: ProductSnapshot | null,
  alternative: ProductSnapshot | null,
  requested: ProductSnapshot | null,
  constraintSlots: readonly SlotName[],
  policy: SubstitutionPolicy
): string | null {
  if (s.product.id === recommended?.id || s.product.id === alternative?.id) return null;
  if (s.unusable) return s.unusable;
  // A candidate that was genuinely in the running to be the substitute is explained by the
  // substitution rule, not by the exact-match rule it was never going to satisfy.
  if (
    requested !== null &&
    s.product.id !== requested.id &&
    s.satisfiesConstraints &&
    s.product.stockQty > 0 &&
    !preservesSubstitutionInvariants(requested, s.product, constraintSlots, policy)
  ) {
    return `not an honest substitute: ${describeDifferences(requested, s.product, constraintSlots, policy)}`;
  }
  if (s.mismatch) return s.mismatch;
  if (s.product.stockQty <= 0) return 'out of stock';
  return 'lower ranked than the selected product';
}

function describeDifferences(
  requested: ProductSnapshot,
  candidate: ProductSnapshot,
  constraintSlots: readonly SlotName[],
  policy: SubstitutionPolicy
): string {
  const exempt = new Set<string>((policy.varyAttributes ?? []).map(String));
  for (const slot of constraintSlots) {
    exempt.add(String(slot));
    exempt.add(`${String(slot)}s`);
  }
  const keys = policy.matchAttributes
    ? [...policy.matchAttributes]
    : [...new Set([...Object.keys(requested.attributes), ...Object.keys(candidate.attributes)])].filter(
        (k) => !exempt.has(k)
      );
  return keys
    .filter(
      (key) =>
        normalize(requested.attributes[key] ?? '') !== normalize(candidate.attributes[key] ?? '')
    )
    .sort(compareIds)
    .map((key) => `${key} differs`)
    .join(', ');
}

/**
 * Product snapshot integrity and display safety.
 *
 * `ProductSnapshot.contentHash` exists precisely so that price, stock, title and sku cannot
 * change under a fixed revision without detection — but a hash nobody verifies is decoration.
 * Titles and SKUs are merchant-controlled strings that render with product provenance and NO
 * FactCitation, so a title making a policy commitment is refused outright.
 */
export function productDefect(product: ProductSnapshot): string | null {
  if (!isProductContentHashConsistent(product)) {
    return 'content hash does not match the snapshot';
  }
  const claim = screenProductText(product.title);
  if (claim !== null) return `title makes an uncitable '${claim}' commitment`;
  if (product.title.length > MAX_RENDERABLE_TEXT_LENGTH) return 'title exceeds the length bound';
  if (!SKU_PATTERN.test(product.sku)) return 'sku is not identifier-shaped';
  if (!Number.isFinite(product.priceCents) || !Number.isFinite(product.stockQty)) {
    return 'price or stock is not a finite number';
  }
  return null;
}

/**
 * Accepted canonical scopes for `contentHash`. As with FactSnapshot.valueHash the contract does
 * not name the scope, so we accept the plausible ones — all of them functions of price, stock,
 * title and sku, which is what the check exists to protect.
 */
export function productContentHashScopes(product: ProductSnapshot): ContentHash[] {
  const { contentHash: _ignored, ...withoutHash } = product;
  const { id, sku, title, priceCents, currency, stockQty, revision, attributes } = product;
  return [
    canonicalHash(withoutHash),
    canonicalHash({ id, sku, title, priceCents, currency, stockQty, revision }),
    canonicalHash({ sku, title, priceCents, currency, stockQty, revision, attributes }),
  ];
}

export function isProductContentHashConsistent(product: ProductSnapshot): boolean {
  return productContentHashScopes(product).includes(product.contentHash);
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
