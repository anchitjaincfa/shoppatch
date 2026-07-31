/**
 * Pure projections shared by the store's authoritative preflight and core's advisory mirror.
 *
 * These live in `core/` rather than `store/` for a dependency reason that matters: the store
 * may depend on core, never the reverse. Defining them here means BOTH preflight
 * implementations import one definition of "what does this snapshot have to match", so the
 * mirror cannot silently drift from the check that actually gates a promotion — while
 * keeping `core/` free of any knowledge of persistence.
 */

import { canonicalHash } from './hash';
import type { ContentHash, FactSnapshot, PolicyFact, ProductSnapshot } from './types';

/**
 * The exact shape an embedded FactSnapshot must equal. Returns null for a row that is not
 * resolvable at all, so a caller cannot accidentally treat a draft or revoked fact as
 * authority.
 */
export function projectFactSnapshot(row: PolicyFact): FactSnapshot | null {
  if (row.status !== 'approved' && row.status !== 'superseded') return null;
  return {
    factId: row.id,
    key: row.key,
    revision: row.revision,
    value: row.value,
    valueHash: row.valueHash,
    provenance: row.provenance,
  };
}

/**
 * ProductSnapshot.contentHash scope, per the normative comment in types.ts: the whole
 * snapshot minus the hash itself. Hashing a subset would let price, stock, title or SKU
 * change under an unchanged revision and still reach a shopper.
 */
export function productContentHash(product: ProductSnapshot): ContentHash {
  const { contentHash: _ignored, ...spec } = product;
  void _ignored;
  return canonicalHash(spec);
}
