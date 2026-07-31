/**
 * Acts are derived from actions.
 *
 * The property under test is an impossibility claim: there is no input to the runtime that
 * produces a frame claiming an act without the action that constitutes it. That holds because
 * `deriveActs` is the only producer of `Act` values and it is a pure function of `actions` —
 * these tests pin both halves of that argument.
 */

import { describe, expect, it } from 'vitest';
import { articleId, copyId, productId, slotName } from '@/core/ids';
import { actsForAction, deriveActs, runTurn } from '@/core/runtime';
import type { Act, FactCitation, PerformedAction } from '@/core/types';
import { FACTS, makeInput, makeManifest } from './fixtures';

const CITATION: FactCitation = {
  factId: FACTS[0].factId,
  key: FACTS[0].key,
  revision: FACTS[0].revision,
  valueHash: FACTS[0].valueHash,
};

const ALL_ACTS: Act[] = [
  'answered_policy',
  'cited_source',
  'asked_qualifying',
  'offered_alternative',
  'handled_objection',
  'recommended_product',
  'escalated',
  'abstained',
];

const MESSAGES = [
  'what is your return policy',
  'do you ship internationally',
  'how long is the warranty',
  'can I get a discount code',
  'I am looking for running shoes',
  'can I speak to a human',
  'buying shoes online feels risky',
  'do you have the black trail shoe in size 11',
  'trail shoes in size 10 please',
  'qqqq zzzz',
];

describe('act derivation', () => {
  it('derives frame.acts from frame.actions on every turn', () => {
    const manifest = makeManifest();
    for (const message of MESSAGES) {
      const { frame } = runTurn(makeInput(message, { manifest }));
      expect(frame.acts).toEqual(deriveActs(frame.actions));
    }
  });

  it('makes an act without a corresponding action impossible', () => {
    const manifest = makeManifest();
    for (const message of MESSAGES) {
      const { frame } = runTurn(makeInput(message, { manifest }));
      const supported = new Set(frame.actions.flatMap(actsForAction));
      for (const act of frame.acts) {
        expect(supported.has(act), `act '${act}' had no supporting action`).toBe(true);
      }
      // ...and nothing is silently dropped either.
      for (const act of supported) expect(frame.acts).toContain(act);
    }
  });

  it('claims no acts at all when no action was performed', () => {
    expect(deriveActs([])).toEqual([]);
  });

  it('requires citations before it will claim cited_source', () => {
    const withoutCitations: PerformedAction = {
      kind: 'policy_answer',
      articleId: articleId('art.returns'),
      citations: [],
    };
    expect(deriveActs([withoutCitations])).toEqual(['answered_policy']);

    const withCitations: PerformedAction = { ...withoutCitations, citations: [CITATION] };
    expect(deriveActs([withCitations])).toEqual(['answered_policy', 'cited_source']);

    const objection: PerformedAction = {
      kind: 'objection_handled',
      label: 'purchase_risk',
      citations: [],
    };
    expect(deriveActs([objection])).toEqual(['handled_objection']);
  });

  it('maps each action kind to its constituting acts', () => {
    const table: [PerformedAction, Act[]][] = [
      [{ kind: 'policy_answer', articleId: articleId('a'), citations: [CITATION] }, ['answered_policy', 'cited_source']],
      [{ kind: 'recommendation', productId: productId('p'), productRevision: 1 }, ['recommended_product']],
      [
        { kind: 'alternative', productId: productId('p'), productRevision: 1, stockQtyAtDecision: 3 },
        ['offered_alternative'],
      ],
      [{ kind: 'slot_question', slot: slotName('size'), copyId: copyId('c') }, ['asked_qualifying']],
      [{ kind: 'objection_handled', label: 'x', citations: [CITATION] }, ['handled_objection', 'cited_source']],
      [{ kind: 'escalation', triggerId: 'esc.human', reason: 'r' }, ['escalated']],
      [{ kind: 'abstention', reason: 'below_threshold' }, ['abstained']],
    ];
    for (const [action, acts] of table) {
      expect(new Set(actsForAction(action))).toEqual(new Set(acts));
    }
  });

  it('produces every act in the vocabulary from some action, and no others', () => {
    const produced = new Set<Act>();
    const actions: PerformedAction[] = [
      { kind: 'policy_answer', articleId: articleId('a'), citations: [CITATION] },
      { kind: 'recommendation', productId: productId('p'), productRevision: 1 },
      { kind: 'alternative', productId: productId('p'), productRevision: 1, stockQtyAtDecision: 1 },
      { kind: 'slot_question', slot: slotName('size'), copyId: copyId('c') },
      { kind: 'objection_handled', label: 'x', citations: [] },
      { kind: 'escalation', triggerId: 't', reason: 'r' },
      { kind: 'abstention', reason: 'below_threshold' },
    ];
    for (const act of deriveActs(actions)) produced.add(act);
    expect([...produced].sort()).toEqual([...ALL_ACTS].sort());
  });

  it('orders and de-duplicates acts stably regardless of action order', () => {
    const a: PerformedAction = { kind: 'policy_answer', articleId: articleId('a'), citations: [CITATION] };
    const b: PerformedAction = { kind: 'objection_handled', label: 'x', citations: [CITATION] };
    expect(deriveActs([a, b])).toEqual(deriveActs([b, a]));
    expect(deriveActs([a, a])).toEqual(deriveActs([a]));
  });
});
