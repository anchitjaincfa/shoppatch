/**
 * Slot extraction and the clarify branch.
 *
 * The headline property is the correction: a shopper who says "size 10" and then "actually
 * size 11" must end the conversation on 11. Getting this wrong is how a deterministic bot
 * recommends the wrong size with total confidence.
 */

import { describe, expect, it } from 'vitest';
import { runTurn } from '@/core/runtime';
import type { ConversationState, RuntimeOutput } from '@/core/types';
import { COPY_IDS, PLAYBOOK_ID, SLOT_NAMES, initialState, makeInput, makeManifest } from './fixtures';
import { assertFrameSound } from './grounding';

const manifest = makeManifest();

/** Drive a multi-turn conversation, threading the caller-owned state exactly as an app would. */
function converse(messages: string[], from: ConversationState = initialState()): RuntimeOutput[] {
  const outputs: RuntimeOutput[] = [];
  let state = from;
  for (const message of messages) {
    const out = runTurn(makeInput(message, { manifest, stateBefore: state }));
    assertFrameSound(out.frame, manifest);
    state = out.stateAfter;
    outputs.push(out);
  }
  return outputs;
}

describe('slot extraction', () => {
  it('lets a later turn correct an earlier answer', () => {
    const [first, second] = converse(['size 10', 'actually size 11']);

    expect(first.frame.slotUpdates).toEqual([
      { slot: SLOT_NAMES.size, from: null, to: '10', matchedCue: 'size' },
    ]);
    expect(first.stateAfter.slots[SLOT_NAMES.size]).toBe('10');

    expect(second.frame.slotsBefore[SLOT_NAMES.size]).toBe('10');
    expect(second.frame.slotUpdates).toEqual([
      { slot: SLOT_NAMES.size, from: '10', to: '11', matchedCue: 'size' },
    ]);
    expect(second.frame.slotsAfter[SLOT_NAMES.size]).toBe('11');
    expect(second.stateAfter.slots[SLOT_NAMES.size]).toBe('11');
  });

  it('takes the last value mentioned within a single message', () => {
    const [only] = converse(['size 10 sorry I meant size 11']);
    expect(only.frame.slotsAfter[SLOT_NAMES.size]).toBe('11');
  });

  it('emits no update when a shopper restates the same value', () => {
    const [, second] = converse(['size 11', 'yes size 11 please']);
    expect(second.frame.slotUpdates).toEqual([]);
    expect(second.frame.slotsAfter[SLOT_NAMES.size]).toBe('11');
  });

  it('accepts a bare value only when it is unambiguous across the playbook', () => {
    // 'black' is claimed by exactly one slot, so it needs no cue; the matched value is the cue.
    const [, turn] = converse(['I am looking for running shoes', 'I would like something in black']);
    expect(turn.frame.slotsAfter[SLOT_NAMES.color]).toBe('black');
    expect(turn.frame.slotUpdates[0].matchedCue).toBe('black');
  });

  it('never invents a value outside the closed vocabulary', () => {
    const [, turn] = converse(['I am looking for running shoes', 'I take a size 13 in most brands']);
    expect(turn.frame.slotsAfter[SLOT_NAMES.size]).toBeUndefined();
    expect(turn.frame.slotUpdates).toEqual([]);
    expect(turn.frame.askedSlot).toBe(SLOT_NAMES.size);
  });

  it('asks for the first missing declared slot using that slot\'s reviewed copy', () => {
    const [turn] = converse(['I am looking for running shoes']);
    expect(turn.frame.outcome).toBe('clarify');
    expect(turn.frame.reasonCode).toBe('slot_missing');
    expect(turn.frame.askedSlot).toBe(SLOT_NAMES.size);
    expect(turn.frame.missingSlots).toEqual([SLOT_NAMES.size, SLOT_NAMES.surface]);
    expect(turn.frame.actions).toEqual([
      { kind: 'slot_question', slot: SLOT_NAMES.size, copyId: COPY_IDS.sizeQuestion },
    ]);
    expect(turn.frame.acts).toEqual(['asked_qualifying']);
    expect(turn.frame.renderedText).toBe('What size do you normally wear?');
    expect(turn.frame.playbookId).toBe(PLAYBOOK_ID);
  });

  it('walks the qualifying questions in declared order and then recommends', () => {
    const turns = converse(['I am looking for running shoes', 'size 10', 'mostly trail']);
    expect(turns.map((t) => t.frame.askedSlot)).toEqual([SLOT_NAMES.size, SLOT_NAMES.surface, null]);
    expect(turns[2].frame.outcome).toBe('respond');
    expect(turns[2].frame.reasonCode).toBe('answered_from_product');
    expect(turns[2].frame.missingSlots).toEqual([]);
  });

  it('carries the active playbook across turns that name no intent at all', () => {
    const [, second] = converse(['I am looking for running shoes', 'size 10']);
    expect(second.frame.playbookId).toBe(PLAYBOOK_ID);
    expect(second.stateAfter.activePlaybookId).toBe(PLAYBOOK_ID);
  });

  it('reports slotsBefore, slotUpdates and slotsAfter as a consistent transition', () => {
    const turns = converse(['size 10', 'actually size 11 on trail']);
    for (const { frame } of turns) {
      const replayed = { ...frame.slotsBefore };
      for (const update of frame.slotUpdates) {
        expect(replayed[update.slot] ?? null).toBe(update.from);
        replayed[update.slot] = update.to;
      }
      expect(replayed).toEqual(frame.slotsAfter);
    }
  });
});
