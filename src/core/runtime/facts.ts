/**
 * Fact resolution — where the safety guarantee becomes STRUCTURAL rather than aspirational.
 *
 * An article is a binding: template fact slots -> FactKeys. Answering it requires resolving
 * every one of those keys against the pinned FactSnapshots in the manifest, minus the live
 * RevocationOverlay. If ANY required fact fails, the article is unanswerable and the decision
 * policy abstains — there is no partial render, no "answer the rest of the sentence", no
 * degraded mode. The renderer literally cannot emit a fact segment without a FactSnapshot.
 *
 * Three failures are distinguished, because they mean different things to the merchant:
 *   'missing'       — nothing in the snapshot answers that key (or the slot was never bound)
 *   'revoked'       — the fact exists and is bound, but the live overlay pulled it
 *   'hash_mismatch' — the snapshot's pinned valueHash does not describe its own value
 */

import { canonicalHash } from '@/core/hash';
import { factKey as makeFactKey } from '@/core/ids';
import type {
  ArticleTemplate,
  BrainManifest,
  ContentHash,
  FactId,
  FactKey,
  FactResolution,
  FactSnapshot,
  GapReasonCode,
  KbArticle,
  RevocationOverlay,
  TemplateSlot,
} from '@/core/types';
import { compareIds } from './retrieval';

export type FactFailure = NonNullable<FactResolution['failure']>;

/** Marker key used when a template declares a fact slot the article never bound. */
export const UNBOUND_FACT_KEY: FactKey = makeFactKey('(unbound)');

/**
 * Highest-revision snapshot for a key. A manifest normally embeds exactly one snapshot per
 * key, but resolving deterministically rather than trusting array order costs nothing and
 * removes an entire class of "it depended on seed order" bug.
 */
export function selectSnapshot(manifest: BrainManifest, key: FactKey): FactSnapshot | null {
  let best: FactSnapshot | null = null;
  for (const snapshot of manifest.facts) {
    if (snapshot.key !== key) continue;
    if (
      best === null ||
      snapshot.revision > best.revision ||
      (snapshot.revision === best.revision && compareIds(snapshot.factId, best.factId) < 0)
    ) {
      best = snapshot;
    }
  }
  return best;
}

/**
 * Integrity check for a pinned snapshot.
 *
 * `ContentHash` is documented as "sha256 over canonical JSON — scope is named per field", and
 * FactSnapshot.valueHash does not name its scope in the type. Rather than hard-code one guess
 * and make every honest manifest fail closed, we accept any of the three canonical scopes a
 * compiler could reasonably have used. All three are functions of `value`, so mutating a value
 * under a pinned hash — the attack this check exists to catch — invalidates all of them.
 */
export function valueHashScopes(snapshot: FactSnapshot): ContentHash[] {
  const { factId, key, revision, value } = snapshot;
  return [
    canonicalHash(value),
    canonicalHash({ key, revision, value }),
    canonicalHash({ factId, key, revision, value }),
  ];
}

export function isValueHashConsistent(snapshot: FactSnapshot): boolean {
  return valueHashScopes(snapshot).includes(snapshot.valueHash);
}

export interface FactResolver {
  resolve(slot: TemplateSlot, key: FactKey): FactResolution;
  /** Resolution keyed only by fact key, for objections and guardrails (no template slot). */
  resolveKey(key: FactKey): FactResolution;
}

export function createFactResolver(
  manifest: BrainManifest,
  overlay: RevocationOverlay
): FactResolver {
  const revoked = new Set<FactId>(overlay.revokedFactIds);

  const resolve = (slot: TemplateSlot, key: FactKey): FactResolution => {
    if (key === UNBOUND_FACT_KEY) return { slot, key, resolved: null, failure: 'missing' };
    const snapshot = selectSnapshot(manifest, key);
    if (!snapshot) return { slot, key, resolved: null, failure: 'missing' };
    // Revocation is checked before integrity: a revoked fact is revoked whatever its hash says.
    if (revoked.has(snapshot.factId)) return { slot, key, resolved: null, failure: 'revoked' };
    if (!isValueHashConsistent(snapshot)) {
      return { slot, key, resolved: null, failure: 'hash_mismatch' };
    }
    return { slot, key, resolved: snapshot, failure: null };
  };

  return {
    resolve,
    resolveKey: (key: FactKey) => resolve(key as unknown as TemplateSlot, key),
  };
}

/**
 * Required facts for an article, derived from the TEMPLATE's declared fact slots (never from a
 * separate list on the article, which could drift). Slots are visited in sorted order so the
 * trace is stable regardless of template authoring order.
 */
export function resolveArticleFacts(
  article: KbArticle,
  template: ArticleTemplate,
  resolver: FactResolver
): FactResolution[] {
  return [...template.factSlots]
    .sort((a, b) => compareIds(a.slot, b.slot))
    .map(({ slot }) => resolver.resolve(slot, article.factBindings[slot] ?? UNBOUND_FACT_KEY));
}

/** First failure in resolution order, or null when every required fact resolved. */
export function firstFailure(resolutions: readonly FactResolution[]): FactFailure | null {
  for (const r of resolutions) if (r.failure !== null) return r.failure;
  return null;
}

export function factsBySlot(
  resolutions: readonly FactResolution[]
): ReadonlyMap<TemplateSlot, FactSnapshot> {
  const map = new Map<TemplateSlot, FactSnapshot>();
  for (const r of resolutions) if (r.resolved) map.set(r.slot, r.resolved);
  return map;
}

/**
 * Failure -> the gap the merchant has to close.
 *
 * CONTRACT NOTE: GapReasonCode has no member for 'hash_mismatch'. It maps to
 * 'missing_required_fact' — from the shopper's side a fact we cannot trust is a fact we do not
 * have — and the precise failure remains visible in `frame.retrieval.factResolutions`.
 */
export function gapReasonForFailure(failure: FactFailure): GapReasonCode {
  return failure === 'revoked' ? 'fact_revoked' : 'missing_required_fact';
}
