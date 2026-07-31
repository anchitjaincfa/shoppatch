/**
 * The decision policy's precedence order, and the branches not covered by the
 * retrieval/slot/product suites: escalation, objections and guardrails.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { factId } from '@/core/ids';
import { runTurn } from '@/core/runtime';
import { FACTS, FACT_IDS, FACT_KEYS, PLAYBOOK, emptyOverlay, makeInput, makeManifest } from './fixtures';
import { assertFrameSound } from './grounding';

const manifest = makeManifest();

describe('decision policy', () => {
  it('(a) escalates first, before anything else is considered', () => {
    const { frame } = runTurn(makeInput('this is risky, can I speak to a human about size 11', { manifest }));
    assertFrameSound(frame, manifest);

    expect(frame.outcome).toBe('escalate');
    expect(frame.reasonCode).toBe('escalation_trigger');
    expect(frame.escalationTriggerId).toBe('esc.human');
    expect(frame.actions).toEqual([
      { kind: 'escalation', triggerId: 'esc.human', reason: 'Shopper asked to speak to a person' },
    ]);
    expect(frame.acts).toEqual(['escalated']);
    // The merchant-authored trigger reason travels on the ACTION, never into the rendered text.
    expect(frame.renderedText).not.toContain('Shopper asked');
    expect(frame.renderedText).toBe("I'll bring in a member of the team to take this from here.");
  });

  it('(b) answers an objection only from its required fact, and cites it', () => {
    const { frame } = runTurn(makeInput('buying shoes online feels risky', { manifest }));
    assertFrameSound(frame, manifest);

    expect(frame.objections).toEqual([{ label: 'purchase_risk', matchedCues: ['risky'] }]);
    expect(frame.outcome).toBe('respond');
    const action = frame.actions[0];
    expect(action.kind).toBe('objection_handled');
    if (action.kind !== 'objection_handled') throw new Error('unreachable');
    expect(action.label).toBe('purchase_risk');
    expect(action.citations.map((c) => c.key)).toEqual([FACT_KEYS.returnsWindow]);
    expect(frame.acts).toEqual(['handled_objection', 'cited_source']);
    expect(frame.renderedText).toContain('30 days');
  });

  it('(b) abstains when the objection\'s required fact is revoked', () => {
    const { frame } = runTurn(
      makeInput('buying shoes online feels risky', {
        manifest,
        overlay: emptyOverlay([FACT_IDS.returnsWindow]),
      })
    );
    assertFrameSound(frame, manifest);

    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('objection_requires_fact');
    expect(frame.actions).toEqual([{ kind: 'abstention', reason: 'objection_requires_fact' }]);
    expect(frame.retrieval.factResolutions[0].failure).toBe('revoked');
    expect(frame.renderedText).not.toContain('30 days');
  });

  it('(b) beats (c): an objection is answered even while a slot is still missing', () => {
    const { frame } = runTurn(
      makeInput('I want running shoes but buying online feels risky', { manifest })
    );
    expect(frame.missingSlots.length).toBeGreaterThan(0);
    expect(frame.outcome).toBe('respond');
    expect(frame.actions[0].kind).toBe('objection_handled');
    expect(frame.askedSlot).toBeNull();
  });

  it('records the handled objection in the state transition', () => {
    const out = runTurn(makeInput('buying shoes online feels risky', { manifest }));
    expect(out.stateAfter.handledObjections).toEqual(['purchase_risk']);
  });

  it('blocks reviewed copy that offers a discount nobody authorized', () => {
    const { frame } = runTurn(makeInput('can I get a discount code', { manifest }));
    assertFrameSound(frame, manifest);

    expect(frame.firedGuardrail).toEqual({
      kind: 'forbid_discount_authority',
      blockedSegmentText: 'I can apply a discount code to this order for you.',
    });
    expect(frame.outcome).toBe('abstain');
    // CONTRACT NOTE: 'guardrail_block' is a ReasonCode but not a GapReasonCode, so the action
    // carries the honest underlying gap while the frame names the guardrail.
    expect(frame.reasonCode).toBe('guardrail_block');
    expect(frame.actions).toEqual([{ kind: 'abstention', reason: 'missing_required_fact' }]);
    expect(frame.renderedText).not.toContain('discount');
    // The guardrail's authorizing lookup is in the trace.
    expect(frame.retrieval.factResolutions.some((r) => r.key === FACT_KEYS.discountAuthority)).toBe(
      true
    );
  });

  it('lets the same copy through once the authorizing fact says yes', () => {
    const authorized = makeManifest({
      facts: [
        ...FACTS,
        {
          factId: factId('fact_discount_authority'),
          key: FACT_KEYS.discountAuthority,
          revision: 1,
          value: { type: 'boolean' as const, value: true },
          valueHash: canonicalHash({ type: 'boolean', value: true }),
          provenance: FACTS[0].provenance,
        },
      ],
    });
    const { frame } = runTurn(makeInput('can I get a discount code', { manifest: authorized }));
    expect(frame.firedGuardrail).toBeNull();
    expect(frame.outcome).toBe('respond');
    expect(frame.renderedText).toContain('discount code');
  });

  it('populates the full frame on every turn', () => {
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    expect(frame.playbookId).toBeNull();
    expect(frame.requiredSlots).toEqual([]);
    expect(frame.objections).toEqual([]);
    expect(frame.retrieval.threshold).toBe(manifest.retrieval.answerThreshold);
    expect(frame.retrieval.selectedArticleId).not.toBeNull();
    expect(frame.retrieval.candidates.every((c) => c.matchedTerms.length > 0)).toBe(true);
    expect(frame.productCandidates).toEqual([]);
    expect(frame.firedGuardrail).toBeNull();
    expect(frame.askedSlot).toBeNull();
    expect(frame.escalationTriggerId).toBeNull();
    expect(frame.slotsBefore).toEqual({});
    expect(frame.slotUpdates).toEqual([]);
    expect(frame.slotsAfter).toEqual({});
  });

  it('exposes the playbook contract it is enforcing', () => {
    const { frame } = runTurn(makeInput('I am looking for running shoes', { manifest }));
    expect(frame.playbookId).toBe(PLAYBOOK.id);
    expect(frame.requiredSlots).toEqual(PLAYBOOK.requiredSlots.map((s) => s.name));
  });
});
