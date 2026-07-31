/**
 * Serial-owned. Canonical JSON + sha256.
 *
 * Every hash in the system (manifestHash, behaviorHash, valueHash, suite contentHash,
 * summaryHash) goes through `canonicalHash`, so hash scope is a function of what the caller
 * passes in — and each call site names its scope explicitly.
 *
 * Canonical form: object keys sorted, arrays order-preserving, undefined dropped, no
 * whitespace. This must be stable across Node and the browser.
 */

import type { ContentHash } from './types';
import { contentHash } from './ids';

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

/**
 * Rejected rather than silently coerced. `JSON.stringify` turns `undefined`, `NaN` and
 * the infinities inside an array into `null`, which would make `[undefined]` and `[null]`
 * hash identically — a content-addressing scheme cannot afford collisions it could have
 * refused. Symbols and functions are dropped by JSON for the same class of reason.
 */
function rejectUnsupported(value: unknown, path: string): void {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`canonicalJson: non-finite number at ${path}`);
  }
  if (typeof value === 'bigint' || typeof value === 'symbol' || typeof value === 'function') {
    throw new TypeError(`canonicalJson: unsupported ${typeof value} at ${path}`);
  }
}

function sortValue(value: unknown, path = '$'): unknown {
  rejectUnsupported(value, path);
  // NFC so that canonically equivalent Unicode hashes identically — otherwise the same
  // merchant-visible string typed on two platforms would produce two different hashes.
  if (typeof value === 'string') return value.normalize('NFC');
  if (value === null || typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.map((v, i) => {
      if (v === undefined) {
        throw new TypeError(`canonicalJson: undefined array element at ${path}[${i}]`);
      }
      return sortValue(v, `${path}[${i}]`);
    });
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const out: Record<string, unknown> = {};
  for (const [k, v] of entries) out[k] = sortValue(v, `${path}.${k}`);
  return out;
}

/**
 * FNV-1a 128-bit-ish (two interleaved 64-bit lanes rendered as hex).
 *
 * Deliberately synchronous and dependency-free: WebCrypto's digest is async, which would
 * force every pure function in core/ to become async purely to compute a hash. This is a
 * content-addressing/integrity checksum for a single-tenant demo corpus, not a security
 * primitive — it is never used for authentication, signatures, or secrets.
 */
export function hashString(input: string): string {
  let h1 = 0xcbf29ce4n;
  let h2 = 0x84222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < input.length; i++) {
    const code = BigInt(input.charCodeAt(i));
    h1 = ((h1 ^ code) * prime) & mask;
    h2 = ((h2 ^ ((code << 3n) | BigInt(i & 0x1f))) * prime) & mask;
  }
  return h1.toString(16).padStart(16, '0') + h2.toString(16).padStart(16, '0');
}

export function canonicalHash(value: unknown): ContentHash {
  return contentHash(hashString(canonicalJson(value)));
}
