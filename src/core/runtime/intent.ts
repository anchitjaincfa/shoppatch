/**
 * Deterministic intent classification, playbook selection, objection and escalation detection.
 *
 * There is no classifier model here and no similarity threshold to tune: an intent is matched
 * when the merchant's own declared terms occur in the message. Two kinds of evidence select a
 * playbook, and both are inspectable in the trace:
 *
 *   1. INTENT EVIDENCE — tokens of a `triggerIntents` entry occur in the message
 *      ('product_fit' contributes the tokens 'product' and 'fit').
 *   2. QUALIFYING EVIDENCE — the shopper volunteered an answer to one of the playbook's own
 *      qualifying questions ("size 11" pairs the cue 'size' with the vocabulary value '11').
 *
 * A playbook needs at least one of (1) or a cue+value pair from (2); a bare vocabulary value
 * is never enough to open a sales flow.
 */

import type {
  BrainManifest,
  ConversationState,
  EscalationTrigger,
  ObjectionSpec,
  Playbook,
} from '@/core/types';
import { foldTokens, matchTerms, tokenize, tokenizeAll } from './tokenize';
import { compareIds } from './retrieval';

export interface ObjectionMatch {
  spec: ObjectionSpec;
  label: string;
  matchedCues: string[];
}

export interface EscalationMatch {
  trigger: EscalationTrigger;
  matchedCues: string[];
}

export interface IntentResult {
  intent: string;
  playbook: Playbook | null;
  /** True when the playbook came from conversation state rather than from this message. */
  carriedOver: boolean;
  playbookScore: number;
  objections: ObjectionMatch[];
  escalation: EscalationMatch | null;
}

export const INTENT_ESCALATION = 'escalation';
export const INTENT_OBJECTION = 'objection';
export const INTENT_CONTINUATION = 'playbook_continuation';
export const INTENT_GENERAL = 'general_question';
export const INTENT_UNKNOWN = 'unknown';

export function classifyIntent(
  manifest: BrainManifest,
  state: ConversationState,
  message: string
): IntentResult {
  const tokens = new Set(foldTokens(tokenizeAll(message)));
  const playbooks = [...manifest.playbooks].sort((a, b) => compareIds(a.id, b.id));

  // ── playbook selection ──
  let best: { playbook: Playbook; score: number; intent: string } | null = null;
  for (const playbook of playbooks) {
    const scored = scorePlaybook(playbook, message, tokens);
    if (scored === null) continue;
    if (best === null || scored.score > best.score) {
      best = { playbook, score: scored.score, intent: scored.intent };
    }
  }

  const carried =
    best === null && state.activePlaybookId !== null
      ? (playbooks.find((p) => p.id === state.activePlaybookId) ?? null)
      : null;

  const playbook = best?.playbook ?? carried;
  const carriedOver = best === null && carried !== null;

  // ── objections ──
  // Scoped to the active playbook when there is one; otherwise every playbook's known
  // objections are in scope, because "that seems risky" deserves a cited answer either way.
  const objectionScope = playbook ? [playbook] : playbooks;
  const objections: ObjectionMatch[] = [];
  for (const pb of objectionScope) {
    for (const spec of pb.knownObjections) {
      const matchedCues = matchTerms(message, spec.cues);
      if (matchedCues.length > 0) objections.push({ spec, label: spec.label, matchedCues });
    }
  }
  objections.sort((a, b) => compareIds(a.label, b.label));

  // ── escalation ──
  // Always scanned across ALL playbooks: "let me talk to a human" must escalate regardless of
  // which flow, if any, happens to be open.
  const triggers = playbooks
    .flatMap((p) => p.escalationTriggers)
    .sort((a, b) => compareIds(a.id, b.id));
  let escalation: EscalationMatch | null = null;
  for (const trigger of triggers) {
    const matchedCues = matchTerms(message, trigger.cues);
    if (matchedCues.length > 0) {
      escalation = { trigger, matchedCues };
      break;
    }
  }

  const intent = escalation
    ? INTENT_ESCALATION
    : objections.length > 0
      ? INTENT_OBJECTION
      : best
        ? best.intent
        : carriedOver
          ? INTENT_CONTINUATION
          : tokens.size === 0
            ? INTENT_UNKNOWN
            : INTENT_GENERAL;

  return {
    intent,
    playbook,
    carriedOver,
    playbookScore: best?.score ?? 0,
    objections,
    escalation,
  };
}

function scorePlaybook(
  playbook: Playbook,
  message: string,
  tokens: ReadonlySet<string>
): { score: number; intent: string } | null {
  // (1) intent evidence.
  //
  // An intent name is matched by its CONTENT tokens (stopwords dropped), and at least half of
  // them must occur. One incidental word must not open a sales flow: 'what_should_i_buy'
  // sharing only 'what' with "what is your return policy" is a coincidence, not an intent.
  let intentEvidence = 0;
  let intentName = '';
  for (const trigger of [...playbook.triggerIntents].sort()) {
    const contentTokens = new Set(foldTokens(tokenize(trigger)));
    if (contentTokens.size === 0) continue;
    const hits = [...contentTokens].filter((t) => tokens.has(t)).length;
    if (hits * 2 < contentTokens.size) continue;
    if (hits > intentEvidence) {
      intentEvidence = hits;
      intentName = trigger;
    }
  }

  // (2) qualifying evidence
  let cueHits = 0;
  let valueHits = 0;
  for (const spec of playbook.requiredSlots) {
    cueHits += matchTerms(message, spec.cues).length;
    valueHits += matchTerms(message, spec.values).length;
  }

  const qualified = cueHits > 0 && valueHits > 0;
  if (intentEvidence === 0 && !qualified) return null;

  const score = intentEvidence * 2 + cueHits + valueHits;
  const fallbackName = [...playbook.triggerIntents].sort()[0] ?? playbook.id;
  return { score, intent: intentEvidence > 0 ? intentName : fallbackName };
}
