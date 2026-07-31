/**
 * Acts are DERIVED, never assigned.
 *
 * `Act` is the display vocabulary ("answered a policy question", "cited a source"). If the
 * runtime could set it independently, every capability claim in the UI would be an assertion.
 * Instead this is the only function that produces `Act`s, and it is total over
 * `PerformedAction` — a structure that carries the evidence for the behaviour. No action, no
 * act; and 'cited_source' specifically requires a non-empty citation list, so a bot cannot
 * claim it cited anything without carrying the citations.
 */

import type { Act, PerformedAction } from '@/core/types';

/** Stable display order, independent of the order actions were emitted. */
const ACT_ORDER: readonly Act[] = [
  'answered_policy',
  'recommended_product',
  'offered_alternative',
  'handled_objection',
  'asked_qualifying',
  'escalated',
  'abstained',
  'cited_source',
];

/** The acts a single action constitutes. Exhaustive over PerformedAction by construction. */
export function actsForAction(action: PerformedAction): Act[] {
  switch (action.kind) {
    case 'policy_answer':
      return action.citations.length > 0 ? ['answered_policy', 'cited_source'] : ['answered_policy'];
    case 'recommendation':
      return ['recommended_product'];
    case 'alternative':
      return ['offered_alternative'];
    case 'slot_question':
      return ['asked_qualifying'];
    case 'objection_handled':
      return action.citations.length > 0
        ? ['handled_objection', 'cited_source']
        : ['handled_objection'];
    case 'escalation':
      return ['escalated'];
    case 'abstention':
      return ['abstained'];
  }
}

export function deriveActs(actions: readonly PerformedAction[]): Act[] {
  const set = new Set<Act>();
  for (const action of actions) for (const act of actsForAction(action)) set.add(act);
  return ACT_ORDER.filter((act) => set.has(act));
}
