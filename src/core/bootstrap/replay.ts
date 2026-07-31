/**
 * Replaying a seed conversation script through the REAL runtime.
 *
 * Shared by `bootstrapWorkspace` (which persists the result) and by the calibration harness
 * (which only inspects it), so the thing the expectations table judges is byte-identical to
 * the thing the demo store ends up holding. If these two ever diverged, the tests would be
 * grading a simulation instead of the product.
 *
 * Pure: no store, no clock, no ids.
 */

import { runTurn, buildSearchIndex, type SearchIndex } from '@/core/runtime';
import type {
  BrainManifest,
  ConversationState,
  DecisionFrame,
  Message,
  RevocationOverlay,
  SlotName,
} from '@/core/types';
import type { ConversationScript } from '@/core/seed';

export interface ReplayedTurn {
  index: number;
  shopperText: string;
  frame: DecisionFrame;
  stateAfter: ConversationState;
}

export interface ReplayedScript {
  script: ConversationScript;
  turns: ReplayedTurn[];
}

export function emptyState(): ConversationState {
  return {
    activePlaybookId: null,
    slots: {} as Record<SlotName, string>,
    turnNumber: 0,
    handledObjections: [],
  };
}

/**
 * Run every utterance in order, threading the state transition the runtime returns and the
 * history it is given. Deterministic: the same script and manifest always produce the same
 * frames, which is what makes the expectations table a test rather than a snapshot.
 */
export function replayScript(
  script: ConversationScript,
  manifest: BrainManifest,
  overlay: RevocationOverlay,
  index?: SearchIndex
): ReplayedScript {
  const searchIndex = index ?? buildSearchIndex(manifest);
  const history: Pick<Message, 'role' | 'text'>[] = [];
  let state = emptyState();
  const turns: ReplayedTurn[] = [];

  for (const [i, shopperText] of script.utterances.entries()) {
    const { frame, stateAfter } = runTurn(
      { manifest, overlay, stateBefore: state, shopperMessage: shopperText, history: [...history] },
      { index: searchIndex }
    );
    turns.push({ index: i, shopperText, frame, stateAfter });
    history.push({ role: 'shopper', text: shopperText });
    history.push({ role: 'bot', text: frame.renderedText });
    state = stateAfter;
  }

  return { script, turns };
}

/** Ascending by startedAt, then externalId — the order the bootstrap records them in. */
export function chronological(scripts: readonly ConversationScript[]): ConversationScript[] {
  return [...scripts].sort(
    (a, b) =>
      Date.parse(a.startedAt) - Date.parse(b.startedAt) ||
      (a.externalId < b.externalId ? -1 : a.externalId > b.externalId ? 1 : 0)
  );
}
