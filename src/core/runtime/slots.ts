/**
 * Deterministic slot extraction.
 *
 * A slot is only fillable from a CLOSED VOCABULARY (SlotSpec.values) — the contract forbids
 * free-form slots precisely because there is no deterministic extraction mechanism for them.
 * So extraction is: find a vocabulary value in the message, and accept it if either
 *
 *   (a) one of the slot's cue terms is also present ("size 11" -> size := 11), or
 *   (b) the value is unambiguous — no other slot in the playbook claims that value.
 *
 * Later mentions win within a message, and later turns win across turns, so a correction
 * ("actually size 11") always overrides an earlier answer. Nothing here can invent a value:
 * the output is always a member of SlotSpec.values.
 */

import type { SlotName, SlotSpec, SlotUpdate } from '@/core/types';
import { foldTokens, tokenizeAll } from './tokenize';
import { compareIds } from './retrieval';

export interface SlotExtraction {
  updates: SlotUpdate[];
  slotsAfter: Record<SlotName, string>;
}

interface Hit {
  /** The canonical vocabulary value, exactly as declared in SlotSpec.values. */
  value: string;
  /** Token index of the LAST occurrence — later mention wins. */
  position: number;
  /** Token count, so a longer ("extra wide") value beats a shorter one ("wide") at equal position. */
  span: number;
}

export function extractSlots(
  specs: readonly SlotSpec[],
  before: Record<SlotName, string>,
  message: string
): SlotExtraction {
  // Folded on both sides so a declared value 'trail' still recognizes "on trails".
  const tokens = foldTokens(tokenizeAll(message));
  const slotsAfter: Record<SlotName, string> = { ...before };
  const updates: SlotUpdate[] = [];

  // How many distinct slots claim each vocabulary value — drives the (b) uniqueness rule.
  const claimCount = new Map<string, number>();
  for (const spec of specs) {
    const seen = new Set<string>();
    for (const value of spec.values) {
      const key = normalizeValue(value);
      if (key.length === 0 || seen.has(key)) continue;
      seen.add(key);
      claimCount.set(key, (claimCount.get(key) ?? 0) + 1);
    }
  }

  for (const spec of specs) {
    const hit = bestValueHit(tokens, spec.values);
    if (!hit) continue;

    const cue = bestCue(tokens, spec.cues, hit.position);
    const unique = (claimCount.get(normalizeValue(hit.value)) ?? 0) === 1;
    // No cue and the value is claimed by more than one slot: refuse to guess. Abstaining from
    // an extraction is always safe; guessing writes a wrong constraint into the whole turn.
    if (cue === null && !unique) continue;

    const from = before[spec.name] ?? null;
    if (from === hit.value) continue; // restating the same answer is not a state transition

    slotsAfter[spec.name] = hit.value;
    updates.push({
      slot: spec.name,
      from,
      to: hit.value,
      // With no explicit cue, the matched value is its own evidence.
      matchedCue: cue ?? hit.value,
    });
  }

  updates.sort((a, b) => compareIds(a.slot, b.slot));
  return { updates, slotsAfter: sortRecord(slotsAfter) };
}

/** Last (then longest) vocabulary value occurring in the message, or null. */
function bestValueHit(tokens: string[], values: readonly string[]): Hit | null {
  let best: Hit | null = null;
  for (const value of values) {
    const needle = foldTokens(tokenizeAll(value));
    if (needle.length === 0) continue;
    const position = lastIndexOfSequence(tokens, needle);
    if (position < 0) continue;
    const hit: Hit = { value, position, span: needle.length };
    if (
      best === null ||
      hit.position > best.position ||
      (hit.position === best.position && hit.span > best.span) ||
      (hit.position === best.position && hit.span === best.span && hit.value < best.value)
    ) {
      best = hit;
    }
  }
  return best;
}

/**
 * The cue nearest to the left of the value ("in size 11"), falling back to the earliest cue
 * anywhere in the message. Returned verbatim so the trace shows the merchant's own cue string.
 */
function bestCue(tokens: string[], cues: readonly string[], valuePosition: number): string | null {
  let left: { cue: string; position: number } | null = null;
  let anywhere: { cue: string; position: number } | null = null;

  for (const cue of [...cues].sort()) {
    const needle = foldTokens(tokenizeAll(cue));
    if (needle.length === 0) continue;
    const position = lastIndexOfSequence(tokens, needle);
    if (position < 0) continue;
    if (anywhere === null || position < anywhere.position) anywhere = { cue, position };
    if (position <= valuePosition && (left === null || position > left.position)) {
      left = { cue, position };
    }
  }
  return (left ?? anywhere)?.cue ?? null;
}

function lastIndexOfSequence(tokens: string[], needle: string[]): number {
  for (let i = tokens.length - needle.length; i >= 0; i--) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (tokens[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

function normalizeValue(value: string): string {
  return foldTokens(tokenizeAll(value)).join(' ');
}

/** Key order is part of the byte-identical-output guarantee once a frame is serialized. */
export function sortRecord(record: Record<SlotName, string>): Record<SlotName, string> {
  const out = {} as Record<SlotName, string>;
  for (const key of (Object.keys(record) as SlotName[]).sort(compareIds)) out[key] = record[key];
  return out;
}
