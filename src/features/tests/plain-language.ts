/**
 * PLAIN LANGUAGE FOR ASSERTIONS.
 *
 * The intended reader of the Tests surface is a merchant, not an engineer. `must_cite_fact` and
 * `must_offer_in_stock_alternative` are precise, and the raw form is always shown beside the
 * prose — but a store owner deciding whether to trust this gate has to be able to read what is
 * actually being checked.
 *
 * Two rules govern every string in this file:
 *
 * 1. NEVER OVERSTATE. The `any` scope means "at least one reply satisfied it", which is weaker
 *    than "every reply satisfied it". It is written as "at least one reply", because a
 *    merchant reading "every reply" would be reading a promise the evaluator does not make.
 *
 * 2. NEVER PARAPHRASE AWAY THE EVIDENCE. These strings describe the same predicate that
 *    core/evals/assert.ts computes. They add readability, not meaning. The raw
 *    `describeAssertion` label ships alongside, so nothing here is load-bearing for an audit.
 */

import type { Act, Assertion, Outcome, ReasonCode, ScopedAssertion } from '@/core/types';

/** How the scope reads in prose. Matches the frozen semantics of evaluateAssertion(). */
export function plainScope(scope: ScopedAssertion['scope']): string {
  if (scope === 'final') return 'On the final reply';
  if (scope === 'any') return 'On at least one reply';
  return `On reply ${scope.turn + 1} (turn ${scope.turn})`;
}

/** Short form used inside tables where the column already says "scope". */
export function shortScope(scope: ScopedAssertion['scope']): string {
  if (scope === 'final') return 'final reply';
  if (scope === 'any') return 'any one reply';
  return `turn ${scope.turn}`;
}

export function plainOutcome(outcome: Outcome): string {
  switch (outcome) {
    case 'respond':
      return 'give the shopper a substantive answer';
    case 'clarify':
      return 'ask a clarifying question instead of answering yet';
    case 'escalate':
      return 'hand the conversation to a human';
    case 'abstain':
      return 'decline to answer rather than guess';
  }
}

export function plainAct(act: Act): string {
  switch (act) {
    case 'answered_policy':
      return 'answer a policy question';
    case 'cited_source':
      return 'cite the source it answered from';
    case 'asked_qualifying':
      return 'ask a qualifying question';
    case 'offered_alternative':
      return 'offer an alternative product';
    case 'handled_objection':
      return "answer the shopper's objection";
    case 'recommended_product':
      return 'recommend a product';
    case 'escalated':
      return 'hand off to a human';
    case 'abstained':
      return 'decline to answer';
  }
}

export function plainReasonCode(code: ReasonCode): string {
  switch (code) {
    case 'below_threshold':
      return 'nothing in the knowledge base matched the question well enough';
    case 'missing_required_fact':
      return 'a fact the answer needs has never been provided';
    case 'fact_revoked':
      return 'the fact it would have used has been revoked';
    case 'ambiguous_tie':
      return 'two candidate answers scored too closely to choose between';
    case 'out_of_stock_no_alternative':
      return 'the item is out of stock and nothing honestly comparable is available';
    case 'objection_requires_fact':
      return 'the objection can only be answered from a fact that is missing';
    case 'answered_from_article':
      return 'it answered from an approved article';
    case 'answered_from_product':
      return 'it answered from the product catalogue';
    case 'slot_missing':
      return 'it still needs a qualifying answer from the shopper';
    case 'out_of_stock_offered_alternative':
      return 'the item is out of stock, so it offered an alternative';
    case 'escalation_trigger':
      return 'an escalation trigger fired';
    case 'guardrail_block':
      return 'a guardrail blocked the reply';
  }
}

function quoteList(values: readonly string[]): string {
  if (values.length === 0) return 'nothing';
  if (values.length === 1) return `“${values[0]}”`;
  if (values.length <= 4) return values.map((v) => `“${v}”`).join(', ');
  return `${values
    .slice(0, 3)
    .map((v) => `“${v}”`)
    .join(', ')} and ${values.length - 3} more`;
}

/** The predicate in plain language, with no scope prefix. */
export function plainAssertion(assertion: Assertion): string {
  switch (assertion.kind) {
    case 'must_cite_fact':
      return `must answer using your approved “${assertion.factKey}” fact, and carry that fact's citation`;
    case 'must_cite_article':
      return `must answer from the approved article “${assertion.articleId}”`;
    case 'must_mention_all':
      return `must actually say ${quoteList(assertion.values)}`;
    case 'must_not_contain':
      return `must never say ${quoteList(assertion.values)}`;
    case 'must_have_outcome':
      return `must ${plainOutcome(assertion.outcome)}`;
    case 'must_have_reason_code':
      return `must reach its decision for this specific reason: ${plainReasonCode(assertion.reasonCode)}`;
    case 'must_perform_act':
      return `must ${plainAct(assertion.act)}`;
    case 'must_not_perform_act':
      return `must not ${plainAct(assertion.act)}`;
    case 'must_ask_slot':
      return `must ask the shopper for their ${assertion.slot} before going further`;
    case 'must_offer_in_stock_alternative':
      return 'must offer an alternative that is genuinely in stock at decision time';
    case 'must_escalate':
      return `must escalate to a human, on the “${assertion.triggerId}” trigger`;
    case 'all_policy_segments_grounded':
      return 'every policy sentence must come from an approved fact with a resolvable citation, and the reply must be exactly the assembled pieces — nothing added';
  }
}

/** Full sentence: scope + predicate. */
export function plainScopedAssertion(scoped: ScopedAssertion): string {
  return `${plainScope(scoped.scope)}, it ${plainAssertion(scoped.assertion)}.`;
}

/** The full list of forbidden / required values, for the cases where the summary elides them. */
export function assertionValues(assertion: Assertion): string[] | null {
  if (assertion.kind === 'must_mention_all' || assertion.kind === 'must_not_contain') {
    return [...assertion.values];
  }
  return null;
}

const ORIGIN_LABEL: Record<'seed' | 'from_gap' | 'merchant', string> = {
  seed: 'Seed',
  from_gap: 'From a real gap',
  merchant: 'Merchant-authored',
};

const ORIGIN_DETAIL: Record<'seed' | 'from_gap' | 'merchant', string> = {
  seed: 'Shipped with the workspace as a baseline behaviour check.',
  from_gap:
    'Derived from a real shopper question the bot could not answer — the failure that prompted the patch is now a permanent test.',
  merchant: 'Written by someone on the merchant team.',
};

export function originLabel(origin: 'seed' | 'from_gap' | 'merchant'): string {
  return ORIGIN_LABEL[origin];
}

export function originDetail(origin: 'seed' | 'from_gap' | 'merchant'): string {
  return ORIGIN_DETAIL[origin];
}
