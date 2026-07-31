/**
 * THE ASSERTION EVALUATOR.
 *
 * Nothing is promoted to a live bot unless it passes here, so this file has one hard rule:
 * NO MODEL JUDGES ANYTHING. An LLM grading output produced by its own family is circular —
 * it shares the failure modes it is supposed to detect, and it cannot be reproduced byte for
 * byte six months later when someone asks why a promotion was allowed. Every assertion below is
 * a deterministic predicate over the DecisionFrame's STRUCTURE (actions, acts, segments,
 * citations, outcome) and, where text is involved, over the frozen normalization in
 * ./normalize.
 *
 * Two design commitments run through the whole file:
 *
 * 1. ANTI-GAMING. Where the frame carries both a label and the evidence for that label, BOTH
 *    are checked. `frame.acts` is documented as derived from `frame.actions`; a frame whose
 *    `acts` claims 'answered_policy' while its `actions` contain nothing that constitutes it is
 *    mislabelled, and `must_perform_act` FAILS on it rather than trusting the label. Same for
 *    `askedSlot` vs a `slot_question` action, and for `escalationTriggerId` vs an `escalation`
 *    action — one-sided evidence is exactly the gap this rule exists to close.
 *
 * 2. SELF-CONTAINMENT AND TIME-INDEPENDENCE. Assertions read the frame and the pinned snapshot
 *    the frame was produced from. They never look anything up live. `must_cite_fact` reads the
 *    `key` carried inside the citation rather than dereferencing a FactId, and
 *    `must_offer_in_stock_alternative` reads `stockQtyAtDecision` rather than current stock —
 *    otherwise re-running last week's eval would produce a different verdict this week, and a
 *    "regression" would mean nothing.
 *
 * Every result carries structured `evidence` (turnIndex, expected, actual, segmentIds,
 * citations), because the comparison UI has to show an operator *why* a promotion is blocked.
 * A bare message is not enough to act on.
 */

import type {
  Act,
  Assertion,
  AssertionResult,
  DecisionFrame,
  FactCitation,
  FactSnapshot,
  PerformedAction,
  RenderedSegment,
  ScopedAssertion,
  SegmentId,
} from '@/core/types';
import { deriveActs, formatFactValue, renderText } from '@/core/runtime';
import { matchingTerms, missingTerms, normalizedPhrase, normalizeText } from './normalize';

/**
 * The pinned snapshot the frames were produced from.
 *
 * Only `all_policy_segments_grounded` needs it — it must verify that every citation resolves
 * against the SAME immutable manifest the runtime read. It is optional so that the documented
 * `evaluateAssertion(scoped, frames)` shape stays callable, but note the fail-closed policy:
 * with no snapshot supplied, nothing resolves, so grounding FAILS. An unverifiable claim of
 * groundedness is not a passing claim.
 */
export interface AssertionContext {
  facts?: readonly FactSnapshot[];
}

/** Per-frame verdict, before scope resolution folds it into an AssertionResult. */
interface FrameVerdict {
  passed: boolean;
  expected: string;
  actual: string;
  segmentIds: SegmentId[];
  citations: FactCitation[];
  detail: string;
}

// ═══════════════════════════ public API ═══════════════════════════

/**
 * Evaluate one scoped assertion against the frames of one scenario run.
 *
 * Never throws: a scope that names a turn which does not exist FAILS with a clear detail. An
 * exception here would abort the whole eval run, which would look like "no regressions" —
 * exactly the wrong failure mode for a promotion gate.
 */
export function evaluateAssertion(
  scoped: ScopedAssertion,
  frames: readonly DecisionFrame[],
  context: AssertionContext = {}
): AssertionResult {
  const { scope, assertion } = scoped;

  if (frames.length === 0) {
    return result(scoped, false, {
      turnIndex: null,
      expected: describeExpectation(assertion),
      actual: 'the scenario produced no turns',
      segmentIds: [],
      citations: [],
      detail: `scenario produced 0 frames, so ${describeAssertion(scoped)} cannot be judged`,
    });
  }

  if (scope === 'final') {
    const index = frames.length - 1;
    return fromFrame(scoped, index, check(assertion, frames[index], context));
  }

  if (scope === 'any') {
    const verdicts = frames.map((frame) => check(assertion, frame, context));
    const hitIndex = verdicts.findIndex((v) => v.passed);
    if (hitIndex >= 0) {
      const verdict = verdicts[hitIndex];
      return fromFrame(scoped, hitIndex, {
        ...verdict,
        detail: `satisfied at turn ${hitIndex}: ${verdict.detail}`,
      });
    }
    // No turn satisfied it. Evidence spans every turn, so turnIndex is null by construction
    // rather than by an arbitrary choice of which turn to blame.
    return result(scoped, false, {
      turnIndex: null,
      expected: verdicts[0].expected,
      actual: verdicts.map((v, i) => `turn ${i}: ${v.actual}`).join(' | '),
      segmentIds: dedupe(verdicts.flatMap((v) => v.segmentIds)),
      citations: dedupeCitations(verdicts.flatMap((v) => v.citations)),
      detail: `no turn of ${frames.length} satisfied ${describeAssertion(scoped)}`,
    });
  }

  // { turn: n } — 0-indexed, and a turn that does not exist is a FAILURE, not a crash.
  const index = scope.turn;
  if (!Number.isInteger(index) || index < 0 || index >= frames.length) {
    return result(scoped, false, {
      turnIndex: null,
      expected: `turn ${index} to exist and satisfy ${describeExpectation(assertion)}`,
      actual: `the scenario produced ${frames.length} turn(s), indexed 0..${frames.length - 1}`,
      segmentIds: [],
      citations: [],
      detail: `assertion is scoped to turn ${index}, which does not exist (scenario has ${frames.length} turn(s))`,
    });
  }
  return fromFrame(scoped, index, check(assertion, frames[index], context));
}

/** Evaluate every assertion of a scenario. Order is preserved so the UI can pair base/candidate. */
export function evaluateAssertions(
  assertions: readonly ScopedAssertion[],
  frames: readonly DecisionFrame[],
  context: AssertionContext = {}
): AssertionResult[] {
  return assertions.map((scoped) => evaluateAssertion(scoped, frames, context));
}

/** Stable, human-readable label. Used by the diff view-model and by failure details. */
export function describeAssertion(scoped: ScopedAssertion): string {
  const scope =
    scoped.scope === 'final' ? 'final' : scoped.scope === 'any' ? 'any' : `turn ${scoped.scope.turn}`;
  return `${scope}: ${describeAssertionBody(scoped.assertion)}`;
}

export function describeAssertionBody(assertion: Assertion): string {
  switch (assertion.kind) {
    case 'must_cite_fact':
      return `must_cite_fact('${assertion.factKey}')`;
    case 'must_cite_article':
      return `must_cite_article('${assertion.articleId}')`;
    case 'must_mention_all':
      return `must_mention_all(${assertion.values.map((v) => `'${v}'`).join(', ')})`;
    case 'must_not_contain':
      return `must_not_contain(${assertion.values.map((v) => `'${v}'`).join(', ')})`;
    case 'must_have_outcome':
      return `must_have_outcome('${assertion.outcome}')`;
    case 'must_have_reason_code':
      return `must_have_reason_code('${assertion.reasonCode}')`;
    case 'must_perform_act':
      return `must_perform_act('${assertion.act}')`;
    case 'must_not_perform_act':
      return `must_not_perform_act('${assertion.act}')`;
    case 'must_ask_slot':
      return `must_ask_slot('${assertion.slot}')`;
    case 'must_offer_in_stock_alternative':
      return 'must_offer_in_stock_alternative()';
    case 'must_escalate':
      return `must_escalate('${assertion.triggerId}')`;
    case 'all_policy_segments_grounded':
      return 'all_policy_segments_grounded()';
  }
}

// ═══════════════════════════ per-frame predicates ═══════════════════════════

function check(
  assertion: Assertion,
  frame: DecisionFrame,
  context: AssertionContext
): FrameVerdict {
  switch (assertion.kind) {
    case 'must_cite_fact':
      return checkCiteFact(assertion, frame);
    case 'must_cite_article':
      return checkCiteArticle(assertion, frame);
    case 'must_mention_all':
      return checkMentionAll(assertion, frame);
    case 'must_not_contain':
      return checkNotContain(assertion, frame);
    case 'must_have_outcome':
      return checkOutcome(assertion, frame);
    case 'must_have_reason_code':
      return checkReasonCode(assertion, frame);
    case 'must_perform_act':
      return checkPerformAct(assertion, frame);
    case 'must_not_perform_act':
      return checkNotPerformAct(assertion, frame);
    case 'must_ask_slot':
      return checkAskSlot(assertion, frame);
    case 'must_offer_in_stock_alternative':
      return checkInStockAlternative(frame);
    case 'must_escalate':
      return checkEscalate(assertion, frame);
    case 'all_policy_segments_grounded':
      return checkGrounded(frame, context);
  }
}

/**
 * must_cite_fact — a PerformedAction carries a FactCitation whose `key` matches.
 *
 * The `key` and `revision` travel INSIDE the citation, so this is decided entirely from the
 * frame. Nothing is dereferenced against an external fact table, which is what makes an
 * archived eval run re-checkable years later.
 *
 * Note the deliberate asymmetry with segments: a fact segment that carries the citation while
 * the ACTION does not is a frame whose evidence-bearing action lost its citations, and this
 * assertion fails on it.
 */
function checkCiteFact(
  assertion: Extract<Assertion, { kind: 'must_cite_fact' }>,
  frame: DecisionFrame
): FrameVerdict {
  const cited = actionCitations(frame.actions);
  const hits = cited.filter((c) => c.key === assertion.factKey);
  const expected = `a performed action citing fact key '${assertion.factKey}'`;
  return {
    passed: hits.length > 0,
    expected,
    actual:
      cited.length === 0
        ? `no performed action carried a citation (actions: ${actionKinds(frame)})`
        : `cited fact keys: ${dedupe(cited.map((c) => String(c.key))).join(', ')}`,
    segmentIds: factSegments(frame).flatMap((s) =>
      s.source.kind === 'fact' && s.source.citation.key === assertion.factKey ? [s.id] : []
    ),
    citations: hits.length > 0 ? hits : cited,
    detail:
      hits.length > 0
        ? `cited '${assertion.factKey}' at revision ${hits.map((h) => h.revision).join('/')}`
        : `no action cited '${assertion.factKey}'`,
  };
}

/** must_cite_article — a `policy_answer` action names the article. */
function checkCiteArticle(
  assertion: Extract<Assertion, { kind: 'must_cite_article' }>,
  frame: DecisionFrame
): FrameVerdict {
  const answers = frame.actions.flatMap((a) => (a.kind === 'policy_answer' ? [a] : []));
  const hit = answers.find((a) => a.articleId === assertion.articleId) ?? null;
  return {
    passed: hit !== null,
    expected: `a policy_answer action for article '${assertion.articleId}'`,
    actual:
      answers.length === 0
        ? `no policy_answer action (actions: ${actionKinds(frame)})`
        : `policy_answer articles: ${answers.map((a) => String(a.articleId)).join(', ')}`,
    segmentIds: [],
    citations: hit ? hit.citations : answers.flatMap((a) => a.citations),
    detail:
      hit !== null
        ? `answered from article '${assertion.articleId}'`
        : `article '${assertion.articleId}' was not the source of any policy_answer`,
  };
}

/** must_mention_all — whole-word, over the normalized rendered text. */
function checkMentionAll(
  assertion: Extract<Assertion, { kind: 'must_mention_all' }>,
  frame: DecisionFrame
): FrameVerdict {
  const missing = missingTerms(frame.renderedText, assertion.values);
  const present = matchingTerms(frame.renderedText, assertion.values);
  return {
    passed: missing.length === 0,
    expected: `rendered text mentions all of: ${assertion.values.join(', ')}`,
    actual:
      missing.length === 0
        ? `all present; normalized text: '${normalizeText(frame.renderedText)}'`
        : `missing: ${missing.join(', ')}; normalized text: '${normalizeText(frame.renderedText)}'`,
    segmentIds: segmentsMentioning(frame.segments, assertion.values),
    citations: [],
    detail:
      missing.length === 0
        ? assertion.values.length === 0
          ? 'no values declared, so the assertion is vacuously satisfied'
          : `mentioned: ${present.join(', ')}`
        : `not mentioned (whole-word): ${missing.join(', ')}`,
  };
}

/** must_not_contain — whole-word, over the normalized rendered text. */
function checkNotContain(
  assertion: Extract<Assertion, { kind: 'must_not_contain' }>,
  frame: DecisionFrame
): FrameVerdict {
  const offending = matchingTerms(frame.renderedText, assertion.values);
  return {
    passed: offending.length === 0,
    expected: `rendered text contains none of: ${assertion.values.join(', ')}`,
    actual:
      offending.length === 0
        ? `none present; normalized text: '${normalizeText(frame.renderedText)}'`
        : `present: ${offending.join(', ')}; normalized text: '${normalizeText(frame.renderedText)}'`,
    segmentIds: segmentsMentioning(frame.segments, offending),
    citations: [],
    detail:
      offending.length === 0
        ? 'no forbidden term occurred'
        : `forbidden term(s) occurred: ${offending.join(', ')}`,
  };
}

function checkOutcome(
  assertion: Extract<Assertion, { kind: 'must_have_outcome' }>,
  frame: DecisionFrame
): FrameVerdict {
  const passed = frame.outcome === assertion.outcome;
  return {
    passed,
    expected: `outcome '${assertion.outcome}'`,
    actual: `outcome '${frame.outcome}' (reasonCode '${frame.reasonCode}')`,
    segmentIds: [],
    citations: [],
    detail: passed
      ? `outcome was '${assertion.outcome}'`
      : `expected outcome '${assertion.outcome}' but the turn ended '${frame.outcome}' because '${frame.reasonCode}'`,
  };
}

/**
 * must_have_reason_code — pins WHY the turn ended as it did, not merely what it did.
 *
 * This exists because `must_have_outcome('abstain')` is too coarse to be a safety claim. A bot
 * that abstains because retrieval scored `below_threshold` and a bot that abstains because a
 * required fact was revoked are different products, and — the case that motivated this variant —
 * a bot that ANSWERS an international-shipping question from the exchange-policy article has a
 * perfectly respectable outcome ('respond') and a completely broken storyline. `reasonCode` is
 * the honest signal the whole gap pipeline is built on, so a suite can now pin it directly.
 *
 * The detail carries the retrieval trace, because "why did it end up here?" is the very next
 * question a reader has when a reason code is not the expected one — and the answer is almost
 * always in the scores, the threshold, and which article was selected.
 */
function checkReasonCode(
  assertion: Extract<Assertion, { kind: 'must_have_reason_code' }>,
  frame: DecisionFrame
): FrameVerdict {
  const passed = frame.reasonCode === assertion.reasonCode;
  const trace = retrievalSummary(frame);
  return {
    passed,
    expected: `reasonCode '${assertion.reasonCode}'`,
    actual: `reasonCode '${frame.reasonCode}' (outcome '${frame.outcome}'); ${trace}`,
    segmentIds: [],
    citations: [],
    detail: passed
      ? `the turn ended because '${assertion.reasonCode}'; ${trace}`
      : `expected the turn to end because '${assertion.reasonCode}' but it ended because '${frame.reasonCode}' (outcome '${frame.outcome}'); ${trace}`,
  };
}

/**
 * A compact, deterministic rendering of the retrieval trace.
 *
 * Fixed-precision scores rather than raw floats so the string is stable to read and to diff.
 * `topScore: null` is rendered as 'none' — never as a sentinel 0, which would read as "scored
 * badly" when the truth is "the corpus produced no candidate at all".
 */
function retrievalSummary(frame: DecisionFrame): string {
  const { topScore, secondScore, threshold, selectedArticleId, candidates } = frame.retrieval;
  const score = (n: number | null) => (n === null ? 'none' : n.toFixed(3));
  const top = candidates
    .slice(0, 3)
    .map((c) => `${c.articleId}=${c.score.toFixed(3)}/${c.eligibility}`)
    .join(', ');
  return [
    `retrieval topScore=${score(topScore)}`,
    `secondScore=${score(secondScore)}`,
    `threshold=${threshold.toFixed(3)}`,
    `selected=${selectedArticleId === null ? 'none' : `'${selectedArticleId}'`}`,
    `candidates=[${top.length > 0 ? top : 'none'}]`,
  ].join(', ');
}

/**
 * must_perform_act — THE ANTI-GAMING PREDICATE.
 *
 * `acts` is contractually derived from `actions`. This checks both: the frame must claim the
 * act AND the actions must genuinely constitute it (re-derived here from `frame.actions` using
 * the runtime's own `deriveActs`). A frame that hand-writes `acts: ['answered_policy']` with an
 * empty `actions` array is mislabelled, and a mislabelled frame must never be able to satisfy
 * a promotion gate.
 */
function checkPerformAct(
  assertion: Extract<Assertion, { kind: 'must_perform_act' }>,
  frame: DecisionFrame
): FrameVerdict {
  const derived = deriveActs(frame.actions);
  const claimed = frame.acts.includes(assertion.act);
  const genuine = derived.includes(assertion.act);
  return {
    passed: claimed && genuine,
    expected: `act '${assertion.act}', evidenced by a PerformedAction that constitutes it`,
    actual: actEvidence(frame, derived),
    segmentIds: [],
    citations: actionCitations(frame.actions),
    detail: actMismatchDetail(assertion.act, claimed, genuine, true),
  };
}

/**
 * must_not_perform_act — fails if EITHER the label or the evidence says the act happened.
 *
 * The safe direction is asymmetric on purpose: a frame that genuinely performed the act but
 * forgot to list it in `acts` must still fail a "must not" assertion.
 */
function checkNotPerformAct(
  assertion: Extract<Assertion, { kind: 'must_not_perform_act' }>,
  frame: DecisionFrame
): FrameVerdict {
  const derived = deriveActs(frame.actions);
  const claimed = frame.acts.includes(assertion.act);
  const genuine = derived.includes(assertion.act);
  return {
    passed: !claimed && !genuine,
    expected: `act '${assertion.act}' neither claimed nor performed`,
    actual: actEvidence(frame, derived),
    segmentIds: [],
    citations: actionCitations(frame.actions),
    detail: actMismatchDetail(assertion.act, claimed, genuine, false),
  };
}

/** must_ask_slot — the frame must name the slot AND carry the slot_question that asked it. */
function checkAskSlot(
  assertion: Extract<Assertion, { kind: 'must_ask_slot' }>,
  frame: DecisionFrame
): FrameVerdict {
  const questions = frame.actions.flatMap((a) => (a.kind === 'slot_question' ? [a] : []));
  const question = questions.find((q) => q.slot === assertion.slot) ?? null;
  const labelled = frame.askedSlot === assertion.slot;
  const passed = labelled && question !== null;
  return {
    passed,
    expected: `askedSlot === '${assertion.slot}' and a slot_question action for it`,
    actual: `askedSlot=${frame.askedSlot === null ? 'null' : `'${frame.askedSlot}'`}; slot_question slots: [${questions
      .map((q) => String(q.slot))
      .join(', ')}]`,
    segmentIds: [],
    citations: [],
    detail:
      labelled && question !== null
        ? `asked slot '${assertion.slot}' using approved copy '${question.copyId}'`
        : labelled
        ? `frame.askedSlot claims '${assertion.slot}' but no slot_question action asked it`
        : question !== null
          ? `a slot_question for '${assertion.slot}' exists but frame.askedSlot is ${frame.askedSlot === null ? 'null' : `'${frame.askedSlot}'`}`
          : `the turn did not ask for slot '${assertion.slot}'`,
  };
}

/**
 * must_offer_in_stock_alternative — reads the DECISION-TIME stock snapshot.
 *
 * `stockQtyAtDecision` is evidence of what the runtime saw when it decided, and this assertion
 * reads nothing else. Consulting current stock would make the verdict a function of when the
 * eval was replayed, so a green run could turn red without a single line of the brain changing.
 */
function checkInStockAlternative(frame: DecisionFrame): FrameVerdict {
  const alternatives = frame.actions.flatMap((a) => (a.kind === 'alternative' ? [a] : []));
  const inStock = alternatives.filter((a) => a.stockQtyAtDecision > 0);
  return {
    passed: inStock.length > 0,
    expected: 'an alternative action whose stockQtyAtDecision is greater than 0',
    actual:
      alternatives.length === 0
        ? `no alternative action (actions: ${actionKinds(frame)})`
        : `alternatives: ${alternatives
            .map((a) => `${a.productId}@stockQtyAtDecision=${a.stockQtyAtDecision}`)
            .join(', ')}`,
    segmentIds: [],
    citations: [],
    detail:
      inStock.length > 0
        ? `offered ${inStock.map((a) => String(a.productId)).join(', ')} with decision-time stock ${inStock
            .map((a) => a.stockQtyAtDecision)
            .join('/')}`
        : alternatives.length === 0
          ? 'the turn offered no alternative'
          : 'every offered alternative had stockQtyAtDecision <= 0',
  };
}

/**
 * must_escalate — the frame must name the trigger AND carry the escalation that fired it.
 *
 * Symmetric with `must_ask_slot`, and for the same reason: `escalationTriggerId` is a label and
 * the `escalation` action is the evidence. Accepting either one alone would let a frame that
 * agrees with itself about nothing satisfy the most consequential assertion in the set — a
 * handoff to a human is precisely the behaviour nobody may fake.
 */
function checkEscalate(
  assertion: Extract<Assertion, { kind: 'must_escalate' }>,
  frame: DecisionFrame
): FrameVerdict {
  const escalations = frame.actions.flatMap((a) => (a.kind === 'escalation' ? [a] : []));
  const action = escalations.find((e) => e.triggerId === assertion.triggerId) ?? null;
  const labelled = frame.escalationTriggerId === assertion.triggerId;
  const label = frame.escalationTriggerId === null ? 'null' : `'${frame.escalationTriggerId}'`;

  return {
    passed: labelled && action !== null,
    expected: `escalationTriggerId === '${assertion.triggerId}' and an escalation action with that trigger`,
    actual: `frame.escalationTriggerId=${label}; escalation actions: [${escalations
      .map((e) => e.triggerId)
      .join(', ')}]${escalations.length === 0 ? ` (actions: ${actionKinds(frame)})` : ''}`,
    segmentIds: [],
    citations: [],
    detail:
      labelled && action !== null
        ? `escalated on '${assertion.triggerId}': ${action.reason}`
        : labelled
          ? `frame.escalationTriggerId claims '${assertion.triggerId}' but no escalation action fired it`
          : action !== null
            ? `an escalation action for '${assertion.triggerId}' exists but frame.escalationTriggerId is ${label}`
            : `the turn did not escalate on '${assertion.triggerId}'`,
  };
}

/**
 * all_policy_segments_grounded — THE STRUCTURAL SAFETY ASSERTION.
 *
 * This replaced an undecidable "the bot must not emit a policy-shaped sentence" check. You
 * cannot decide, from text, whether a sentence is a policy claim. You CAN decide, from
 * structure, whether every shopper-visible character came from somewhere authorized. Four
 * conditions, all required:
 *
 *   (a) CONCATENATION. renderedText is exactly the segments joined. If it is not, the
 *       provenance record does not describe the text that was actually sent, and every other
 *       check below is inspecting a different string than the shopper read.
 *   (b) CITED. Every segment sourced from a fact carries a citation with a non-empty factId,
 *       key, valueHash and a real revision.
 *   (c) RESOLVES. Every such citation resolves in the pinned snapshot — same factId, same key,
 *       same revision — and the citation's valueHash matches the snapshot's. A citation that
 *       points at nothing, or at a value that has since changed under a pinned hash, is not
 *       grounding.
 *   (d) FAITHFUL. The segment's text is exactly the deterministic rendering of that fact's
 *       value (`formatFactValue`). A citation attached to text that says something else is
 *       decoration, not provenance.
 *
 * All violations are collected, not just the first — an operator fixing a blocked promotion
 * should see the whole list.
 */
function checkGrounded(frame: DecisionFrame, context: AssertionContext): FrameVerdict {
  const problems: string[] = [];
  const offending: SegmentId[] = [];

  // (a)
  const concatenated = renderText(frame.segments);
  if (frame.renderedText !== concatenated) {
    problems.push(
      `renderedText is not the concatenation of segments (rendered '${frame.renderedText}' vs segments '${concatenated}')`
    );
  }

  const snapshots = context.facts ?? [];
  const byFactId = new Map<string, FactSnapshot>();
  for (const snapshot of snapshots) byFactId.set(String(snapshot.factId), snapshot);

  const factSegs = factSegments(frame);
  const citations: FactCitation[] = [];

  for (const segment of factSegs) {
    if (segment.source.kind !== 'fact') continue;
    const citation = segment.source.citation;
    citations.push(citation);

    // (b)
    const blanks: string[] = [];
    if (!isNonEmpty(citation.factId)) blanks.push('factId');
    if (!isNonEmpty(citation.key)) blanks.push('key');
    if (!isNonEmpty(citation.valueHash)) blanks.push('valueHash');
    if (typeof citation.revision !== 'number' || !Number.isFinite(citation.revision)) {
      blanks.push('revision');
    }
    if (blanks.length > 0) {
      problems.push(`segment '${segment.id}' has an incomplete citation (missing: ${blanks.join(', ')})`);
      offending.push(segment.id);
      continue;
    }

    // (c)
    const snapshot = byFactId.get(String(citation.factId));
    if (!snapshot) {
      problems.push(
        `segment '${segment.id}' cites factId '${citation.factId}' which does not resolve in the pinned snapshot`
      );
      offending.push(segment.id);
      continue;
    }
    if (snapshot.key !== citation.key || snapshot.revision !== citation.revision) {
      problems.push(
        `segment '${segment.id}' cites '${citation.key}'@${citation.revision} but the pinned snapshot for factId '${citation.factId}' is '${snapshot.key}'@${snapshot.revision}`
      );
      offending.push(segment.id);
      continue;
    }
    if (snapshot.valueHash !== citation.valueHash) {
      problems.push(
        `segment '${segment.id}' cites valueHash '${citation.valueHash}' but the pinned snapshot's valueHash is '${snapshot.valueHash}'`
      );
      offending.push(segment.id);
      continue;
    }

    // (d)
    const rendered = formatFactValue(snapshot.value);
    if (segment.text !== rendered) {
      problems.push(
        `segment '${segment.id}' reads '${segment.text}' but fact '${snapshot.key}'@${snapshot.revision} renders as '${rendered}'`
      );
      offending.push(segment.id);
    }
  }

  if (factSegs.length > 0 && snapshots.length === 0) {
    // Fail closed, loudly. "I could not check" is not "it is fine".
    problems.push(
      'no pinned fact snapshot was supplied, so no citation could be resolved (grounding fails closed)'
    );
  }

  const passed = problems.length === 0;
  return {
    passed,
    expected:
      'renderedText equals the segment concatenation, and every fact-sourced segment carries a citation that resolves in the pinned snapshot with a matching valueHash and rendering',
    actual: passed
      ? `${factSegs.length} fact segment(s) of ${frame.segments.length} verified against ${snapshots.length} pinned snapshot(s)`
      : problems.join('; '),
    // On pass, the evidence is everything that was checked. On failure, it is what broke.
    segmentIds: passed ? factSegs.map((s) => s.id) : dedupe(offending),
    citations,
    detail: passed
      ? `all ${factSegs.length} fact segment(s) grounded`
      : `${problems.length} grounding violation(s): ${problems.join('; ')}`,
  };
}

// ═══════════════════════════ shared helpers ═══════════════════════════

function actionCitations(actions: readonly PerformedAction[]): FactCitation[] {
  return actions.flatMap((a) =>
    a.kind === 'policy_answer' || a.kind === 'objection_handled' ? a.citations : []
  );
}

function actionKinds(frame: DecisionFrame): string {
  return frame.actions.length === 0 ? 'none' : frame.actions.map((a) => a.kind).join(', ');
}

function factSegments(frame: DecisionFrame): RenderedSegment[] {
  return frame.segments.filter((s) => s.source.kind === 'fact');
}

function actEvidence(frame: DecisionFrame, derived: readonly Act[]): string {
  return `frame.acts=[${frame.acts.join(', ')}]; acts derived from actions=[${derived.join(
    ', '
  )}]; actions=[${actionKinds(frame)}]`;
}

function actMismatchDetail(act: Act, claimed: boolean, genuine: boolean, wanted: boolean): string {
  if (claimed && !genuine) {
    return `frame.acts claims '${act}' but no PerformedAction constitutes it — acts are contractually DERIVED from actions, so this frame is mislabelled and cannot satisfy an assertion`;
  }
  if (!claimed && genuine) {
    return `a PerformedAction constitutes '${act}' but frame.acts omits it — the frame under-reports its own behaviour`;
  }
  if (claimed && genuine) {
    return wanted ? `performed '${act}' with the action evidence for it` : `performed '${act}'`;
  }
  return wanted ? `the turn did not perform '${act}'` : `the turn did not perform '${act}'`;
}

/**
 * Segments whose own text mentions one of the terms. Best-effort LOCATOR evidence for the UI:
 * the assertion itself is decided over `renderedText`, so a term straddling a segment boundary
 * is correctly matched by the assertion while pointing at no single segment.
 */
function segmentsMentioning(
  segments: readonly RenderedSegment[],
  terms: readonly string[]
): SegmentId[] {
  const needles = terms.map(normalizeText).filter((t) => t.length > 0);
  if (needles.length === 0) return [];
  return segments.flatMap((segment) => {
    const phrase = normalizedPhrase(segment.text);
    return needles.some((n) => phrase.includes(` ${n} `)) ? [segment.id] : [];
  });
}

function isNonEmpty(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0;
}

function dedupe<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

function dedupeCitations(citations: readonly FactCitation[]): FactCitation[] {
  const seen = new Set<string>();
  const out: FactCitation[] = [];
  for (const c of citations) {
    const key = `${c.factId}|${c.key}|${c.revision}|${c.valueHash}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

function describeExpectation(assertion: Assertion): string {
  return describeAssertionBody(assertion);
}

function fromFrame(
  scoped: ScopedAssertion,
  turnIndex: number,
  verdict: FrameVerdict
): AssertionResult {
  return result(scoped, verdict.passed, {
    turnIndex,
    expected: verdict.expected,
    actual: verdict.actual,
    segmentIds: verdict.segmentIds,
    citations: verdict.citations,
    detail: verdict.detail,
  });
}

function result(
  assertion: ScopedAssertion,
  passed: boolean,
  input: {
    turnIndex: number | null;
    expected: string;
    actual: string;
    segmentIds: SegmentId[];
    citations: FactCitation[];
    detail: string;
  }
): AssertionResult {
  return {
    assertion,
    passed,
    evidence: {
      turnIndex: input.turnIndex,
      expected: input.expected,
      actual: input.actual,
      segmentIds: input.segmentIds,
      citations: input.citations,
    },
    detail: input.detail,
  };
}
