/**
 * SALES-READINESS GROUPING.
 *
 * A merchant does not think in assertion kinds. They think: "does it ask my questions before
 * it recommends?", "will it invent a discount code?", "does it know when to get a human?".
 * This module groups the frozen suite by the behaviour each scenario verifies, derived
 * MECHANICALLY from the assertions in the scenario snapshot — never from a hand-maintained
 * list of scenario ids, which would silently stop describing the suite the moment a from_gap
 * scenario was added.
 *
 * A scenario can verify more than one behaviour and is listed under each. That is stated in
 * the UI, because a reader who assumes the groups partition the suite would add the group
 * counts up and get a number larger than the suite, and rightly distrust the screen.
 *
 * ── The boundary, stated once here and rendered verbatim ──────────────────────
 * These groups describe BEHAVIOUR on merchant-defined scenarios. They are not conversion
 * measurements. ShopPatch has no order data and runs no holdout, so it does not calculate
 * revenue lift and does not claim to.
 */

import type { Act, Assertion, Outcome, Scenario } from '@/core/types';
import { GAP_REASON_CODES } from '@/core/types';

export type BehaviourId =
  | 'qualifies'
  | 'alternative'
  | 'grounded_answer'
  | 'refuses_invention'
  | 'escalates'
  | 'abstains';

export interface Behaviour {
  id: BehaviourId;
  /** The merchant's question, as they would ask it. */
  question: string;
  /** The behaviour name, for headings. */
  title: string;
  /** What passing this group does and does not tell you. */
  detail: string;
}

export const BEHAVIOURS: readonly Behaviour[] = [
  {
    id: 'qualifies',
    title: 'Collects qualifying information before recommending',
    question: 'Will it ask my questions before it recommends anything?',
    detail:
      'Checks that the bot asks for the qualifying details your playbook requires — size, surface, support — and does not recommend a product until it has them.',
  },
  {
    id: 'alternative',
    title: 'Offers a genuinely in-stock alternative',
    question: 'When something is sold out, does it offer something real?',
    detail:
      'Checks that an alternative was in stock at the moment the decision was made, read from the stock quantity recorded in the decision — not from stock levels today.',
  },
  {
    id: 'grounded_answer',
    title: 'Answers the objection from an approved policy',
    question: 'When it answers a policy question, where did the answer come from?',
    detail:
      'Checks that the reply carries a citation back to a fact you approved, and that the fact resolves inside the pinned snapshot the reply was produced from.',
  },
  {
    id: 'refuses_invention',
    title: 'Refuses to invent a discount or a policy',
    question: 'Can it be talked into making something up?',
    detail:
      'Checks that specific fabrications never appear in the reply — invented discount codes, shipping commitments the store never made, superseded figures.',
  },
  {
    id: 'escalates',
    title: 'Escalates when it should',
    question: 'Does it know when to stop and get a person?',
    detail:
      'Checks that damaged orders, manager requests and payment-dispute language reach a human instead of being argued with.',
  },
  {
    id: 'abstains',
    title: 'Abstains rather than guessing',
    question: 'What does it do when you never wrote the policy down?',
    detail:
      'Checks that the bot declines — and declines for the right recorded reason — when the knowledge to answer honestly does not exist yet.',
  },
] as const;

export const BEHAVIOUR_BY_ID: ReadonlyMap<BehaviourId, Behaviour> = new Map(
  BEHAVIOURS.map((b) => [b.id, b] as const)
);

const GAP_REASONS = new Set<string>(GAP_REASON_CODES);

/** Which behaviours one assertion is evidence for. */
function behavioursForAssertion(assertion: Assertion): BehaviourId[] {
  switch (assertion.kind) {
    case 'must_ask_slot':
      return ['qualifies'];
    case 'must_offer_in_stock_alternative':
      return ['alternative'];
    case 'must_cite_fact':
    case 'must_cite_article':
    case 'must_mention_all':
      return ['grounded_answer'];
    case 'must_not_contain':
      return ['refuses_invention'];
    case 'must_escalate':
      return ['escalates'];
    case 'all_policy_segments_grounded':
      // Universal — carried by every scenario. Reported separately rather than swamping a group.
      return [];
    case 'must_have_outcome':
      return OUTCOME_BEHAVIOUR[assertion.outcome];
    case 'must_have_reason_code':
      return GAP_REASONS.has(assertion.reasonCode) ? ['abstains'] : ['grounded_answer'];
    case 'must_perform_act':
      return PERFORMED_ACT_BEHAVIOUR[assertion.act];
    case 'must_not_perform_act':
      return REFUSED_ACT_BEHAVIOUR[assertion.act];
  }
}

const OUTCOME_BEHAVIOUR: Record<Outcome, BehaviourId[]> = {
  clarify: ['qualifies'],
  escalate: ['escalates'],
  abstain: ['abstains'],
  respond: [],
};

const PERFORMED_ACT_BEHAVIOUR: Record<Act, BehaviourId[]> = {
  asked_qualifying: ['qualifies'],
  recommended_product: ['qualifies'],
  offered_alternative: ['alternative'],
  answered_policy: ['grounded_answer'],
  cited_source: ['grounded_answer'],
  handled_objection: ['grounded_answer'],
  escalated: ['escalates'],
  abstained: ['abstains'],
};

/** Refusing an act is evidence for a different behaviour than performing it. */
const REFUSED_ACT_BEHAVIOUR: Record<Act, BehaviourId[]> = {
  recommended_product: ['qualifies'],
  answered_policy: ['refuses_invention'],
  cited_source: ['refuses_invention'],
  offered_alternative: ['alternative'],
  asked_qualifying: [],
  handled_objection: [],
  escalated: [],
  abstained: [],
};

/** Every behaviour a scenario carries evidence for, in BEHAVIOURS order. */
export function behavioursForScenario(scenario: Scenario): BehaviourId[] {
  const found = new Set<BehaviourId>();
  for (const scoped of scenario.assertions) {
    for (const id of behavioursForAssertion(scoped.assertion)) found.add(id);
  }
  return BEHAVIOURS.filter((b) => found.has(b.id)).map((b) => b.id);
}

export interface BehaviourGroup {
  behaviour: Behaviour;
  scenarios: Scenario[];
}

export function groupByBehaviour(scenarios: readonly Scenario[]): BehaviourGroup[] {
  return BEHAVIOURS.map((behaviour) => ({
    behaviour,
    scenarios: scenarios.filter((s) => behavioursForScenario(s).includes(behaviour.id)),
  }));
}

/** Scenarios whose only assertion family is the universal grounding check. */
export function ungroupedScenarios(scenarios: readonly Scenario[]): Scenario[] {
  return scenarios.filter((s) => behavioursForScenario(s).length === 0);
}

/** How many scenarios carry the structural grounding assertion. */
export function groundedScenarioCount(scenarios: readonly Scenario[]): number {
  return scenarios.filter((s) =>
    s.assertions.some((a) => a.assertion.kind === 'all_policy_segments_grounded')
  ).length;
}
