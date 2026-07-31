/**
 * THE PROVENANCE GUARANTEE, tested directly.
 *
 * The claim under test: a shopper conversation can create DEMAND for an answer but can
 * never create the answer. So a drafted patch must contain zero FactValues, no matter how
 * answer-shaped the shopper messages were.
 */

import { describe, expect, it } from 'vitest';
import { deterministicIdFactory, templateId } from '@/core/ids';
import {
  bindFactSlots,
  chooseTemplate,
  computePatchBehaviorHash,
  draftPatchFromCluster,
  provideFact,
  requiredFactKeys,
  scoreTemplates,
  type PatchTarget,
} from '@/core/patches';
import type { GapCluster, Patch } from '@/core/types';
import {
  ACTOR,
  BASE_VERSION_ID,
  BOT,
  CLUSTER,
  GAPS,
  KEY_INTL_FEE,
  KEY_INTL_REGIONS,
  SLOT_FEE,
  SLOT_REGIONS,
  TEMPLATES,
  TPL_INTL,
  fixedClock,
} from './fixtures';

const TARGET: PatchTarget = {
  botId: BOT,
  baseVersionId: BASE_VERSION_ID,
  observedGeneration: 3,
  actor: ACTOR,
};

function draft(cluster: GapCluster = CLUSTER): Patch {
  return draftPatchFromCluster(
    cluster,
    GAPS,
    TEMPLATES,
    TARGET,
    fixedClock,
    deterministicIdFactory()
  );
}

/** Every FactValue discriminant. Used to prove none of them appears anywhere in a draft. */
const FACT_VALUE_TYPES = new Set(['countries', 'window', 'fee', 'duration', 'boolean', 'text']);

function findFactValueShapes(value: unknown, path = '$'): string[] {
  if (value === null || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap((v, i) => findFactValueShapes(v, `${path}[${i}]`));
  const record = value as Record<string, unknown>;
  const hits: string[] = [];
  if (typeof record.type === 'string' && FACT_VALUE_TYPES.has(record.type)) hits.push(path);
  for (const [k, v] of Object.entries(record)) hits.push(...findFactValueShapes(v, `${path}.${k}`));
  return hits;
}

describe('draftPatchFromCluster — provenance', () => {
  it('seeds every required fact input as unknown, with no value', () => {
    const patch = draft();

    expect(patch.factInputs.length).toBeGreaterThan(0);
    for (const input of patch.factInputs) {
      expect(input.status).toBe('unknown');
      // Structural, not stringly: the 'provided' branch is the only one with a value.
      expect(Object.prototype.hasOwnProperty.call(input, 'value')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(input, 'provenance')).toBe(false);
      expect((input as { policyTaskId: unknown }).policyTaskId).toBeNull();
    }
    expect(patch.status).toBe('awaiting_facts');
    expect(patch.revision).toBe(1);
    expect(patch.candidateVersionId).toBeNull();
    expect(patch.approvedEvalRunId).toBeNull();
  });

  it('contains NO FactValue anywhere, even though the shopper stated an answer', () => {
    // gap_1 says "international shipping is $18 flat" — an answer-shaped shopper claim.
    const patch = draft();
    expect(findFactValueShapes(patch)).toEqual([]);
  });

  /**
   * API-SHAPE ARGUMENT (the structural half of the guarantee):
   * the only exported function that can put a FactValue into a patch is `provideFact`, and
   * its signature is (patch, key, VALUE, PROVENANCE, template) — the value is a structured
   * FactValue supplied by the caller and the provenance is mandatory and positional. There
   * is no exported function of shape (string) => FactValue, no parser, and no overload of
   * provideFact that omits provenance. `draftPatchFromCluster` — the one function that
   * reads shopper text — cannot express a value: FactValue is not even imported by draft.ts.
   */
  it('confines shopper text to evidence, never to the article binding or fact inputs', () => {
    const patch = draft();
    const shopperClaim = '$18 flat';

    expect(patch.evidence.map((e) => e.quotedQuestion)).toContain(
      'Do you ship to Canada? I heard international shipping is $18 flat.'
    );
    expect(JSON.stringify(patch.factInputs)).not.toContain(shopperClaim);
    expect(JSON.stringify(patch.proposedArticle)).not.toContain(shopperClaim);

    // provideFact demands a value AND a provenance AND the reviewed template, positionally.
    expect(provideFact.length).toBe(5);
  });

  it('takes evidence only from the cluster members, ordered by (createdAt, id)', () => {
    const patch = draft();
    expect(patch.evidence.map((e) => e.gapEventId)).toEqual(['gap_1', 'gap_2']);
    expect(patch.evidence.map((e) => e.conversationId)).toEqual(['cnv_1', 'cnv_2']);
    // 'gap_other' is not a member and must not leak in.
    expect(JSON.stringify(patch.evidence)).not.toContain('warranty');
  });
});

describe('draftPatchFromCluster — template selection', () => {
  it('chooses the best reviewed template with an inspectable score', () => {
    const ranked = scoreTemplates(CLUSTER, TEMPLATES);
    expect(ranked[0].templateId).toBe(TPL_INTL);
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
    expect(ranked[0].matchedTopicTerms).toContain('shipping');
    expect(ranked[0].matchedFactKeys).toEqual([KEY_INTL_REGIONS, KEY_INTL_FEE]);
    expect(ranked[0].slotCoverage).toBe(1);
    expect(ranked[0].reasons.join(' ')).toContain('slot coverage 2/2');

    const chosen = chooseTemplate(CLUSTER, TEMPLATES);
    expect(chosen?.template.id).toBe(TPL_INTL);
  });

  it('binds every template fact slot to a suggested key, values absent', () => {
    const template = TEMPLATES.find((t) => t.id === TPL_INTL)!;
    const bindings = bindFactSlots(CLUSTER, template);
    expect(bindings[SLOT_REGIONS]).toBe(KEY_INTL_REGIONS);
    expect(bindings[SLOT_FEE]).toBe(KEY_INTL_FEE);
    expect(requiredFactKeys(bindings)).toEqual([KEY_INTL_FEE, KEY_INTL_REGIONS]);
  });

  it('synthesises a key from template metadata when the cluster suggests none', () => {
    const bare: GapCluster = { ...CLUSTER, suggestedFactKeys: [] };
    const template = TEMPLATES.find((t) => t.id === TPL_INTL)!;
    const bindings = bindFactSlots(bare, template);
    expect(bindings[SLOT_REGIONS]).toBe('shipping.regions');
    expect(bindings[SLOT_FEE]).toBe('shipping.fee');
  });

  it('derives the article binding and admin-only metadata', () => {
    const patch = draft();
    expect(patch.proposedArticle.templateId).toBe(TPL_INTL);
    expect(patch.proposedArticle.topic).toBe('shipping');
    expect(patch.proposedArticle.title).toBe(
      'International shipping policy — international shipping'
    );
    // Keywords are the cluster's distinguishing terms: retrieval only, never rendered.
    expect(patch.proposedArticle.keywords).toContain('international');
    expect(patch.proposedArticle.factBindings[SLOT_FEE]).toBe(KEY_INTL_FEE);
  });

  it('refuses to propose an unrelated template', () => {
    const unrelated: GapCluster = {
      ...CLUSTER,
      label: 'zzz',
      topTerms: ['zzz'],
      suggestedFactKeys: [],
    };
    expect(() => draft(unrelated)).toThrow(/no reviewed template matches/);
    expect(chooseTemplate(unrelated, TEMPLATES)).toBeNull();
    expect(chooseTemplate(CLUSTER, [])).toBeNull();
  });

  it('is deterministic: same inputs, byte-identical patch', () => {
    const a = draft();
    const b = draft();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('sets behaviorHash over the behaviour-affecting fields only', () => {
    const patch = draft();
    expect(patch.behaviorHash).toBe(computePatchBehaviorHash(patch));
    // Evidence is not behaviour: changing it must not change the hash.
    const reworded: Patch = { ...patch, evidence: [] };
    expect(computePatchBehaviorHash(reworded)).toBe(patch.behaviorHash);
    // The binding is behaviour: changing it must.
    const rebound: Patch = {
      ...patch,
      proposedArticle: { ...patch.proposedArticle, templateId: templateId('tpl.other') },
    };
    expect(computePatchBehaviorHash(rebound)).not.toBe(patch.behaviorHash);
  });
});
