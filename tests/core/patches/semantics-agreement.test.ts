/**
 * ANTI-DRIFT.
 *
 * core/ deliberately does not import store/ — that would invert the layering. The price is
 * two definitions of two shared rules:
 *
 *   1. the behaviour hash        (draft.ts vs semantics.computeBehaviorHash)
 *   2. the frozen fact resolution rule (compile.ts vs semantics.resolveApprovedFactFrom)
 *
 * These tests are what keep that price honest. If either pair ever disagrees, a patch's
 * stored behaviorHash would stop matching what an approval signs, or a compiled version
 * would pin a different fact revision than the store would resolve — both silent.
 */

import { describe, expect, it } from 'vitest';
import { deterministicIdFactory, factId, iso } from '@/core/ids';
import {
  computePatchBehaviorHash,
  draftPatchFromCluster,
  provideFact,
  resolveApprovedFactAt,
  type PatchTarget,
} from '@/core/patches';
import { computeBehaviorHash, resolveApprovedFactFrom } from '@/store/semantics';
import type { ArticleTemplate, Iso8601, Patch, PolicyFact } from '@/core/types';
import {
  ACTOR,
  BASE_VERSION_ID,
  BOT,
  CLUSTER,
  DOC_PROVENANCE,
  GAPS,
  INTL_FEE_VALUE,
  INTL_REGIONS_VALUE,
  KEY_INTL_FEE,
  KEY_INTL_REGIONS,
  TEMPLATES,
  TPL_INTL,
  approvedFact,
  factTable,
  fixedClock,
} from './fixtures';

const TARGET: PatchTarget = {
  botId: BOT,
  baseVersionId: BASE_VERSION_ID,
  observedGeneration: 3,
  actor: ACTOR,
};
const TEMPLATE: ArticleTemplate = TEMPLATES.find((t) => t.id === TPL_INTL)!;

function drafted(): Patch {
  return draftPatchFromCluster(
    CLUSTER,
    GAPS,
    TEMPLATES,
    TARGET,
    fixedClock,
    deterministicIdFactory()
  );
}

describe('behaviorHash agrees with src/store/semantics.ts', () => {
  it('agrees on a freshly drafted patch', () => {
    const patch = drafted();
    expect(patch.behaviorHash).toBe(computeBehaviorHash(patch));
    expect(computePatchBehaviorHash(patch)).toBe(computeBehaviorHash(patch));
  });

  it('agrees after every fact is provided', () => {
    const a = provideFact(drafted(), KEY_INTL_REGIONS, INTL_REGIONS_VALUE, DOC_PROVENANCE, TEMPLATE);
    if (!a.ok) throw new Error(a.message);
    const b = provideFact(a.value, KEY_INTL_FEE, INTL_FEE_VALUE, DOC_PROVENANCE, TEMPLATE);
    if (!b.ok) throw new Error(b.message);

    expect(b.value.behaviorHash).toBe(computeBehaviorHash(b.value));
    // ...and it actually moved, so this is not a vacuous agreement.
    expect(b.value.behaviorHash).not.toBe(a.value.behaviorHash);
  });
});

describe('fact resolution agrees with the frozen store rule', () => {
  const at = (s: string): Iso8601 => iso(s);

  const table: PolicyFact[] = [
    ...factTable(),
    // a later revision that only becomes effective in 2027
    {
      ...approvedFact('fct_intl_fee_v2', KEY_INTL_FEE, 2, {
        type: 'fee',
        amountCents: 2200,
        currency: 'USD',
      }),
      effectiveFrom: at('2027-01-01T00:00:00.000Z'),
    } as PolicyFact,
    // a revision that has already expired
    {
      ...approvedFact('fct_intl_regions_v0', KEY_INTL_REGIONS, 0, {
        type: 'countries',
        included: ['CA'],
        excluded: [],
      }),
      effectiveTo: at('2024-01-01T00:00:00.000Z'),
    } as PolicyFact,
    // a draft revision that must never resolve
    {
      ...approvedFact('fct_intl_regions_draft', KEY_INTL_REGIONS, 9, {
        type: 'countries',
        included: ['XX'],
        excluded: [],
      }),
      status: 'draft',
    } as PolicyFact,
    // a revoked revision
    { ...approvedFact('fct_gone', KEY_INTL_FEE, 5, INTL_FEE_VALUE), status: 'revoked' } as PolicyFact,
  ];

  const instants = [
    '2023-06-01T00:00:00.000Z',
    '2025-01-01T00:00:00.000Z',
    '2026-06-01T00:00:00.000Z',
    '2027-06-01T00:00:00.000Z',
  ];

  for (const key of [KEY_INTL_FEE, KEY_INTL_REGIONS]) {
    for (const instant of instants) {
      it(`agrees for ${key} at ${instant}`, () => {
        const mine = resolveApprovedFactAt(table, key, at(instant));
        const theirs = resolveApprovedFactFrom(table, key, at(instant));
        expect(mine).toEqual(theirs);
      });
    }
  }

  it('is not vacuous — the fixture table actually exercises the rule', () => {
    expect(resolveApprovedFactAt(table, KEY_INTL_FEE, at('2026-06-01T00:00:00.000Z'))?.id).toBe(
      factId('fct_intl_fee')
    );
    expect(resolveApprovedFactAt(table, KEY_INTL_FEE, at('2027-06-01T00:00:00.000Z'))?.id).toBe(
      factId('fct_intl_fee_v2')
    );
    expect(resolveApprovedFactAt(table, KEY_INTL_FEE, at('2023-06-01T00:00:00.000Z'))).toBeNull();
  });
});
