/**
 * Fact provision: the merchant is the only source of a value, and the value must fit the
 * reviewed template slot it is bound to.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { deterministicIdFactory } from '@/core/ids';
import {
  draftPatchFromCluster,
  materializeFacts,
  openPolicyTask,
  provideFact,
  retractFact,
  unknownKeys,
  type PatchTarget,
} from '@/core/patches';
import type { ArticleTemplate, FactValue, Patch, Provenance } from '@/core/types';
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
  KEY_RETURNS_WINDOW,
  TEMPLATES,
  TPL_INTL,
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

function draft(): Patch {
  return draftPatchFromCluster(
    CLUSTER,
    GAPS,
    TEMPLATES,
    TARGET,
    fixedClock,
    deterministicIdFactory()
  );
}

function provideBoth(patch: Patch): Patch {
  const a = provideFact(patch, KEY_INTL_REGIONS, INTL_REGIONS_VALUE, DOC_PROVENANCE, TEMPLATE);
  expect(a.ok).toBe(true);
  if (!a.ok) throw new Error(a.message);
  const b = provideFact(a.value, KEY_INTL_FEE, INTL_FEE_VALUE, DOC_PROVENANCE, TEMPLATE);
  expect(b.ok).toBe(true);
  if (!b.ok) throw new Error(b.message);
  return b.value;
}

describe('provideFact', () => {
  it('records a value with authoritative provenance and leaves the input pure', () => {
    const patch = draft();
    const result = provideFact(
      patch,
      KEY_INTL_REGIONS,
      INTL_REGIONS_VALUE,
      DOC_PROVENANCE,
      TEMPLATE
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const input = result.value.factInputs.find((i) => i.key === KEY_INTL_REGIONS)!;
    expect(input.status).toBe('provided');
    expect(input).toMatchObject({ value: INTL_REGIONS_VALUE, provenance: DOC_PROVENANCE });

    // Purity: the original patch is untouched.
    expect(patch.factInputs.every((i) => i.status === 'unknown')).toBe(true);
    // Still awaiting the other key.
    expect(result.value.status).toBe('awaiting_facts');
    expect(unknownKeys(result.value)).toEqual([KEY_INTL_FEE]);
  });

  it('moves the patch to ready_for_eval once nothing is unknown', () => {
    const ready = provideBoth(draft());
    expect(unknownKeys(ready)).toEqual([]);
    expect(ready.status).toBe('ready_for_eval');
    expect(ready.behaviorHash).not.toBe(draft().behaviorHash);
  });

  it("REJECTS a value carrying 'unknown' provenance", () => {
    const patch = draft();
    const unknownProvenance: Provenance = { kind: 'unknown' };
    const result = provideFact(
      patch,
      KEY_INTL_REGIONS,
      INTL_REGIONS_VALUE,
      unknownProvenance,
      TEMPLATE
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('invalid');
    expect(result.message).toMatch(/unknown' provenance/);
    expect(result.message).toMatch(/openPolicyTask/);
  });

  it('REJECTS a value whose type the template slot does not accept', () => {
    const patch = draft();
    // 'regions' accepts only 'countries'; a fee is not a region list.
    const wrong = provideFact(patch, KEY_INTL_REGIONS, INTL_FEE_VALUE, DOC_PROVENANCE, TEMPLATE);
    expect(wrong.ok).toBe(false);
    if (wrong.ok) return;
    expect(wrong.code).toBe('invalid');
    expect(wrong.message).toContain("slot 'regions' accepts countries");

    // ...and symmetrically, text into a 'fee' slot.
    const prose: FactValue = { type: 'text', value: 'about twenty dollars, usually' };
    const wrong2 = provideFact(patch, KEY_INTL_FEE, prose, DOC_PROVENANCE, TEMPLATE);
    expect(wrong2.ok).toBe(false);
    if (wrong2.ok) return;
    expect(wrong2.message).toContain("slot 'fee' accepts fee");
  });

  it('REJECTS a key this patch does not require, and a foreign template', () => {
    const patch = draft();
    const foreignKey = provideFact(
      patch,
      KEY_RETURNS_WINDOW,
      { type: 'window', days: 30 },
      DOC_PROVENANCE,
      TEMPLATE
    );
    expect(foreignKey.ok).toBe(false);
    if (!foreignKey.ok) expect(foreignKey.code).toBe('not_found');

    const other = TEMPLATES.find((t) => t.id !== TPL_INTL)!;
    const foreignTemplate = provideFact(
      patch,
      KEY_INTL_REGIONS,
      INTL_REGIONS_VALUE,
      DOC_PROVENANCE,
      other
    );
    expect(foreignTemplate.ok).toBe(false);
    if (!foreignTemplate.ok) expect(foreignTemplate.message).toMatch(/is not the patch's template/);
  });

  it('retracts back to unknown', () => {
    const ready = provideBoth(draft());
    const back = retractFact(ready, KEY_INTL_FEE);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.value.status).toBe('awaiting_facts');
    expect(unknownKeys(back.value)).toEqual([KEY_INTL_FEE]);
  });
});

describe('openPolicyTask — the first-class unknown path', () => {
  it('links a task to the still-unknown input and keeps the patch awaiting facts', () => {
    const patch = draft();
    const result = openPolicyTask(
      patch,
      KEY_INTL_FEE,
      ACTOR.id,
      fixedClock,
      deterministicIdFactory()
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const { patch: next, task } = result.value;
    expect(task.status).toBe('open');
    expect(task.factKey).toBe(KEY_INTL_FEE);
    expect(task.raisedByClusterId).toBe(CLUSTER.id);
    expect(task.raisedByPatchId).toBe(patch.id);
    expect(task.resolvedFactId).toBeNull();
    // The task carries DEMAND only — there is no field on it that could hold an answer.
    expect(Object.keys(task).some((k) => /value|answer|text/i.test(k))).toBe(false);

    const input = next.factInputs.find((i) => i.key === KEY_INTL_FEE)!;
    expect(input.status).toBe('unknown');
    expect((input as { policyTaskId: string }).policyTaskId).toBe(task.id);
    expect(next.status).toBe('awaiting_facts');
  });

  it('refuses to open a task over an already-provided value', () => {
    const ready = provideBoth(draft());
    const result = openPolicyTask(
      ready,
      KEY_INTL_FEE,
      null,
      fixedClock,
      deterministicIdFactory()
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('invalid');
  });
});

describe('materializeFacts', () => {
  it('emits approved revisions with authoritative provenance and a value hash', () => {
    const ready = provideBoth(draft());
    const facts = materializeFacts(ready, deterministicIdFactory(), fixedClock, ACTOR);

    expect(facts).toHaveLength(2);
    for (const fact of facts) {
      expect(fact.status).toBe('approved');
      expect(fact.workspaceId).toBe(ready.workspaceId);
      expect(fact.revision).toBe(1);
      expect(fact.valueHash).toBe(canonicalHash(fact.value));
      expect(fact.provenance.kind).not.toBe('unknown');
      expect(fact.effectiveTo).toBeNull();
      expect(fact.createdBy).toBe(ACTOR.id);
    }
    // factInputs are ordered by key, so materialisation is too.
    expect(facts.map((f) => f.key)).toEqual([KEY_INTL_FEE, KEY_INTL_REGIONS]);
  });

  it('continues a key history: revision = previous + 1', () => {
    const ready = provideBoth(draft());
    const existing = [
      ...factTable(),
      // a prior revision 2 of the fee key
      { ...factTable()[2], revision: 2 },
    ];
    const facts = materializeFacts(ready, deterministicIdFactory(), fixedClock, ACTOR, existing);
    const fee = facts.find((f) => f.key === KEY_INTL_FEE)!;
    expect(fee.revision).toBe(3);
  });

  it('never emits a fact for an unknown input', () => {
    const half = provideFact(
      draft(),
      KEY_INTL_REGIONS,
      INTL_REGIONS_VALUE,
      DOC_PROVENANCE,
      TEMPLATE
    );
    if (!half.ok) throw new Error(half.message);
    const facts = materializeFacts(half.value, deterministicIdFactory(), fixedClock, ACTOR);
    expect(facts.map((f) => f.key)).toEqual([KEY_INTL_REGIONS]);
    // No approved fact may exist for a key nobody stands behind.
    expect(facts.some((f) => f.key === KEY_INTL_FEE)).toBe(false);
  });
});
