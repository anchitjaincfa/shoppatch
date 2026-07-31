/**
 * Seed-owned fixed clock.
 *
 * The whole corpus must be byte-identical on every machine and every reload, so nothing in
 * src/core/seed/** may call Date.now() or Math.random(). Every timestamp in the seed is a
 * pure arithmetic offset from SEED_DAY0, which is itself a constant.
 *
 * Date.UTC(...) with literal arguments is a pure function of its arguments — it reads no
 * ambient state — so it is safe here where Date.now() is not.
 */

import { iso } from '@/core/ids';
import type { Iso8601 } from '@/core/types';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/** UTC midnight opening the seed's "today". Every other seed timestamp is relative to this. */
export const SEED_DAY0_MS = Date.UTC(2026, 6, 30, 0, 0, 0, 0);

/** The seed's notion of "now": 2026-07-30T17:00:00.000Z. */
export const SEED_NOW_MS = SEED_DAY0_MS + 17 * HOUR_MS;

export const SEED_NOW: Iso8601 = iso(new Date(SEED_NOW_MS).toISOString());

/** Fixed clock handed to deterministic id factories and any code that wants a `() => number`. */
export const seedClock = (): number => SEED_NOW_MS;

/** `at(3, 14, 05)` → 3 days before the seed's today, at 14:05 UTC. */
export function at(daysAgo: number, hour = 12, minute = 0): Iso8601 {
  return iso(
    new Date(SEED_DAY0_MS - daysAgo * DAY_MS + hour * HOUR_MS + minute * MINUTE_MS).toISOString()
  );
}

/** Whole days between two seed timestamps — used by trend charts over the corpus. */
export function daysBetween(a: Iso8601, b: Iso8601): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
}
