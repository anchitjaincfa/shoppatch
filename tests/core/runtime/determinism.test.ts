/**
 * Reproducibility. If these fail, every eval run in the product is anecdote rather than
 * evidence, because "the candidate regressed" would no longer be distinguishable from noise.
 */

import { describe, expect, it } from 'vitest';
import { canonicalJson } from '@/core/hash';
import { ENGINE } from '@/core/engine-version';
import { runTurn } from '@/core/runtime';
import { makeInput, makeManifest, initialState, PLAYBOOK_ID } from './fixtures';
import { assertFrameSound } from './grounding';

const MESSAGES = [
  'what is your return policy',
  'do you ship internationally',
  'how much is delivery',
  'how long is the warranty',
  'can I get a discount code',
  'I am looking for running shoes',
  'can I speak to a human',
  'buying shoes online feels risky',
  'do you have the black trail shoe in size 11',
  'zzzz qqqq',
  '',
];

describe('determinism', () => {
  it('produces byte-identical output for identical input, run twice', () => {
    for (const message of MESSAGES) {
      const a = runTurn(makeInput(message));
      const b = runTurn(makeInput(message));
      // Canonical JSON: key order, array order, number formatting — everything.
      expect(canonicalJson(a)).toBe(canonicalJson(b));
    }
  });

  it('is a pure function of the input: a fresh manifest object gives the same answer', () => {
    const message = 'what is your return policy';
    const first = runTurn({
      manifest: makeManifest(),
      overlay: { generation: 1, revokedFactIds: [], updatedAt: '2026-01-01T00:00:00.000Z' as never },
      stateBefore: initialState(),
      shopperMessage: message,
      history: [],
    });
    const second = runTurn(makeInput(message));
    expect(canonicalJson(first)).toBe(canonicalJson(second));
  });

  it('every scenario yields a sound frame', () => {
    const manifest = makeManifest();
    for (const message of MESSAGES) {
      const { frame } = runTurn(makeInput(message, { manifest }));
      assertFrameSound(frame, manifest);
    }
  });

  it('stamps the engine versions and deterministic mode on every frame', () => {
    for (const message of MESSAGES) {
      const { frame } = runTurn(makeInput(message));
      expect(frame.engine).toEqual(ENGINE);
      expect(frame.engineMode).toBe('deterministic');
    }
  });

  it('returns the state transition rather than mutating the caller state', () => {
    const stateBefore = initialState();
    const frozen = canonicalJson(stateBefore);
    const out = runTurn(makeInput('I am looking for running shoes', { stateBefore }));
    expect(canonicalJson(stateBefore)).toBe(frozen);
    expect(out.stateAfter.turnNumber).toBe(1);
    expect(out.stateAfter.activePlaybookId).toBe(PLAYBOOK_ID);
  });
});
