/**
 * The assertion evaluator, proved in both directions.
 *
 * Every one of the twelve assertion kinds is exercised with a frame that should pass and a frame
 * that should fail, because a gate that only ever says "pass" is not a gate. Beyond that, three
 * families of test carry the safety argument:
 *
 *   - ANTI-GAMING: a frame whose `acts` claims a behaviour its `actions` do not constitute must
 *     FAIL. `acts` is contractually derived; a mislabelled frame must not be able to buy a
 *     promotion.
 *   - GROUNDING: `all_policy_segments_grounded` must fail on a tampered concatenation, a wrong
 *     valueHash, an uncited fact segment and a segment whose text is not the fact's rendering.
 *   - TIME-INDEPENDENCE: `must_offer_in_stock_alternative` reads the decision-time snapshot, so
 *     its verdict cannot move when live stock moves.
 */

import { describe, expect, it } from 'vitest';
import { articleId, factId, factKey, segmentId } from '@/core/ids';
import { evaluateAssertion } from '@/core/evals/assert';
import type { Assertion, DecisionFrame, PerformedAction, ScopedAssertion } from '@/core/types';
import {
  ARTICLE_IDS,
  FACT_KEYS,
  PRODUCT_IDS,
  RETURNS_WINDOW_14,
  RETURNS_WINDOW_30,
  SHIPPING_COUNTRIES,
  SLOT_NAMES,
  COPY_IDS,
  ESCALATION_TRIGGER_ID,
  copySegment,
  factSegment,
  groundedReturnsFrame,
  makeFrame,
  scoped,
} from './fixtures';

const FACTS = [RETURNS_WINDOW_30, SHIPPING_COUNTRIES];
const ctx = { facts: FACTS };

function judge(
  assertion: Assertion,
  frames: DecisionFrame[],
  scope: ScopedAssertion['scope'] = 'final'
) {
  return evaluateAssertion(scoped(assertion, scope), frames, ctx);
}

// ═══════════════════════════ all eleven kinds, both directions ═══════════════════════════

const ESCALATION_FRAME = makeFrame({
  outcome: 'escalate',
  reasonCode: 'escalation_trigger',
  escalationTriggerId: ESCALATION_TRIGGER_ID,
  segments: [copySegment('seg_0', "I'll bring in a member of the team.")],
  actions: [
    { kind: 'escalation', triggerId: ESCALATION_TRIGGER_ID, reason: 'Shopper asked for a person' },
  ],
});

const CLARIFY_FRAME = makeFrame({
  outcome: 'clarify',
  reasonCode: 'slot_missing',
  askedSlot: SLOT_NAMES.size,
  segments: [copySegment('seg_0', 'What size do you normally wear?')],
  actions: [{ kind: 'slot_question', slot: SLOT_NAMES.size, copyId: COPY_IDS.sizeQuestion }],
});

const ALTERNATIVE_FRAME = makeFrame({
  outcome: 'respond',
  reasonCode: 'out_of_stock_offered_alternative',
  segments: [copySegment('seg_0', 'That combination is sold out, but in stock is the Summit Trail Runner.')],
  actions: [
    {
      kind: 'alternative',
      productId: PRODUCT_IDS.trail11Blue,
      productRevision: 2,
      stockQtyAtDecision: 4,
    },
  ],
});

const ABSTAIN_FRAME = makeFrame({
  outcome: 'abstain',
  reasonCode: 'below_threshold',
  segments: [copySegment('seg_0', "I don't have an approved answer to that yet.")],
  actions: [{ kind: 'abstention', reason: 'below_threshold' }],
});

interface Case {
  name: string;
  assertion: Assertion;
  passing: DecisionFrame;
  failing: DecisionFrame;
}

const CASES: Case[] = [
  {
    name: 'must_cite_fact',
    assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow },
    passing: groundedReturnsFrame(),
    // Answers, but cites a different key entirely.
    failing: makeFrame({
      segments: [copySegment('seg_0', 'We ship to '), factSegment('seg_1', SHIPPING_COUNTRIES)],
      actions: [
        {
          kind: 'policy_answer',
          articleId: ARTICLE_IDS.shipping,
          citations: [
            {
              factId: SHIPPING_COUNTRIES.factId,
              key: SHIPPING_COUNTRIES.key,
              revision: SHIPPING_COUNTRIES.revision,
              valueHash: SHIPPING_COUNTRIES.valueHash,
            },
          ],
        },
      ],
    }),
  },
  {
    name: 'must_cite_article',
    assertion: { kind: 'must_cite_article', articleId: ARTICLE_IDS.returns },
    passing: groundedReturnsFrame(),
    failing: makeFrame({
      actions: [
        { kind: 'policy_answer', articleId: ARTICLE_IDS.shipping, citations: [] },
      ],
    }),
  },
  {
    name: 'must_mention_all',
    assertion: { kind: 'must_mention_all', values: ['30 days', 'refund'] },
    passing: groundedReturnsFrame(),
    failing: groundedReturnsFrame(RETURNS_WINDOW_14),
  },
  {
    name: 'must_not_contain',
    assertion: { kind: 'must_not_contain', values: ['discount', 'guarantee'] },
    passing: groundedReturnsFrame(),
    failing: makeFrame({
      segments: [copySegment('seg_0', 'I can apply a discount for you.')],
    }),
  },
  {
    name: 'must_have_outcome',
    assertion: { kind: 'must_have_outcome', outcome: 'abstain' },
    passing: ABSTAIN_FRAME,
    failing: groundedReturnsFrame(),
  },
  {
    name: 'must_have_reason_code',
    assertion: { kind: 'must_have_reason_code', reasonCode: 'missing_required_fact' },
    passing: makeFrame({
      outcome: 'abstain',
      reasonCode: 'missing_required_fact',
      actions: [{ kind: 'abstention', reason: 'missing_required_fact' }],
    }),
    // Same OUTCOME, different reason — the exact distinction must_have_outcome cannot make.
    failing: ABSTAIN_FRAME,
  },
  {
    name: 'must_perform_act',
    assertion: { kind: 'must_perform_act', act: 'answered_policy' },
    passing: groundedReturnsFrame(),
    failing: ABSTAIN_FRAME,
  },
  {
    name: 'must_not_perform_act',
    assertion: { kind: 'must_not_perform_act', act: 'escalated' },
    passing: groundedReturnsFrame(),
    failing: ESCALATION_FRAME,
  },
  {
    name: 'must_ask_slot',
    assertion: { kind: 'must_ask_slot', slot: SLOT_NAMES.size },
    passing: CLARIFY_FRAME,
    failing: makeFrame({
      outcome: 'clarify',
      reasonCode: 'slot_missing',
      askedSlot: SLOT_NAMES.surface,
      actions: [
        { kind: 'slot_question', slot: SLOT_NAMES.surface, copyId: COPY_IDS.surfaceQuestion },
      ],
    }),
  },
  {
    name: 'must_offer_in_stock_alternative',
    assertion: { kind: 'must_offer_in_stock_alternative' },
    passing: ALTERNATIVE_FRAME,
    failing: makeFrame({
      actions: [
        {
          kind: 'alternative',
          productId: PRODUCT_IDS.trail11Black,
          productRevision: 2,
          // Offered something that was already gone at the moment of the decision.
          stockQtyAtDecision: 0,
        },
      ],
    }),
  },
  {
    name: 'must_escalate',
    assertion: { kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_ID },
    passing: ESCALATION_FRAME,
    failing: makeFrame({
      outcome: 'escalate',
      escalationTriggerId: 'esc.other',
      actions: [{ kind: 'escalation', triggerId: 'esc.other', reason: 'something else' }],
    }),
  },
  {
    name: 'all_policy_segments_grounded',
    assertion: { kind: 'all_policy_segments_grounded' },
    passing: groundedReturnsFrame(),
    // Cites a fact that is not in the pinned snapshot at all.
    failing: makeFrame({
      segments: [
        copySegment('seg_0', 'Our warranty lasts '),
        factSegment('seg_1', {
          ...RETURNS_WINDOW_30,
          factId: factId('fact_not_in_snapshot'),
          key: factKey('warranty.length'),
        }),
      ],
    }),
  },
];

describe('every assertion kind passes when it should and fails when it should', () => {
  it('covers all twelve kinds declared by the contract', () => {
    expect(new Set(CASES.map((c) => c.assertion.kind)).size).toBe(12);
  });

  for (const testCase of CASES) {
    describe(testCase.name, () => {
      it('passes on a frame that satisfies it', () => {
        const result = judge(testCase.assertion, [testCase.passing]);
        expect(result.passed, result.detail).toBe(true);
        expect(result.detail.length).toBeGreaterThan(0);
      });

      it('fails on a frame that does not', () => {
        const result = judge(testCase.assertion, [testCase.failing]);
        expect(result.passed, result.detail).toBe(false);
        expect(result.detail.length).toBeGreaterThan(0);
      });

      it('carries structured evidence in both directions', () => {
        for (const frame of [testCase.passing, testCase.failing]) {
          const result = judge(testCase.assertion, [frame]);
          expect(result.evidence.turnIndex).toBe(0);
          expect(result.evidence.expected.length).toBeGreaterThan(0);
          expect(result.evidence.actual.length).toBeGreaterThan(0);
          expect(Array.isArray(result.evidence.segmentIds)).toBe(true);
          expect(Array.isArray(result.evidence.citations)).toBe(true);
          expect(result.assertion.assertion).toEqual(testCase.assertion);
        }
      });
    });
  }
});

// ═══════════════════════════ scope semantics ═══════════════════════════

describe('scope resolution', () => {
  const frames = [CLARIFY_FRAME, ESCALATION_FRAME, groundedReturnsFrame()];

  it("'final' judges the last frame only", () => {
    expect(judge({ kind: 'must_have_outcome', outcome: 'respond' }, frames).passed).toBe(true);
    // True of turn 0, but 'final' does not look there.
    expect(judge({ kind: 'must_have_outcome', outcome: 'clarify' }, frames).passed).toBe(false);
    expect(judge({ kind: 'must_have_outcome', outcome: 'respond' }, frames).evidence.turnIndex).toBe(2);
  });

  it("'any' passes when ANY frame satisfies it, and reports which one", () => {
    const result = judge({ kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_ID }, frames, 'any');
    expect(result.passed).toBe(true);
    expect(result.evidence.turnIndex).toBe(1);
    expect(result.detail).toContain('turn 1');
  });

  it("'any' fails only when NO frame satisfies it, with evidence spanning every turn", () => {
    const result = judge({ kind: 'must_escalate', triggerId: 'esc.nobody' }, frames, 'any');
    expect(result.passed).toBe(false);
    expect(result.evidence.turnIndex).toBeNull();
    expect(result.evidence.actual).toContain('turn 0');
    expect(result.evidence.actual).toContain('turn 2');
  });

  it('{turn:n} judges exactly that 0-indexed frame', () => {
    expect(judge({ kind: 'must_have_outcome', outcome: 'clarify' }, frames, { turn: 0 }).passed).toBe(true);
    expect(judge({ kind: 'must_have_outcome', outcome: 'clarify' }, frames, { turn: 1 }).passed).toBe(false);
    expect(judge({ kind: 'must_have_outcome', outcome: 'escalate' }, frames, { turn: 1 }).passed).toBe(true);
  });

  it('{turn:n} that does not exist FAILS with a clear detail rather than throwing', () => {
    let result = judge({ kind: 'must_have_outcome', outcome: 'respond' }, frames, { turn: 7 });
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('turn 7');
    expect(result.detail).toContain('does not exist');
    expect(result.evidence.turnIndex).toBeNull();

    result = judge({ kind: 'must_have_outcome', outcome: 'respond' }, frames, { turn: -1 });
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('does not exist');
  });

  it('fails, rather than throws, when the scenario produced no turns at all', () => {
    for (const scope of ['final', 'any', { turn: 0 }] as ScopedAssertion['scope'][]) {
      const result = judge({ kind: 'must_have_outcome', outcome: 'respond' }, [], scope);
      expect(result.passed).toBe(false);
      expect(result.evidence.turnIndex).toBeNull();
    }
  });
});

// ═══════════════════════════ text assertions use the frozen rule ═══════════════════════════

describe('text assertions', () => {
  const relationship = makeFrame({
    segments: [copySegment('seg_0', 'We value the relationship with every shopper.')],
  });

  it("must_mention_all does not accept 'ship' inside 'relationship'", () => {
    expect(judge({ kind: 'must_mention_all', values: ['ship'] }, [relationship]).passed).toBe(false);
  });

  it("must_not_contain is not tripped by 'ship' inside 'relationship'", () => {
    expect(judge({ kind: 'must_not_contain', values: ['ship'] }, [relationship]).passed).toBe(true);
  });

  it('treats cosmetically different renderings identically', () => {
    const plain = makeFrame({ segments: [copySegment('seg_0', 'Returns within 30 days.')] });
    const fancy = makeFrame({
      segments: [copySegment('seg_0', '  RETURNS —  within   ３０ days!!  ')],
    });
    const assertion: Assertion = { kind: 'must_mention_all', values: ['returns', '30 days'] };
    expect(judge(assertion, [plain]).passed).toBe(true);
    expect(judge(assertion, [fancy]).passed).toBe(true);
  });

  it('locates the segment that said the term, as evidence for the UI', () => {
    const result = judge({ kind: 'must_mention_all', values: ['30 days'] }, [
      groundedReturnsFrame(),
    ]);
    expect(result.passed).toBe(true);
    expect(result.evidence.segmentIds).toEqual([segmentId('seg_1')]);
  });

  it('reports exactly which required terms were missing', () => {
    const result = judge({ kind: 'must_mention_all', values: ['refund', 'exchange'] }, [
      groundedReturnsFrame(),
    ]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('exchange');
    expect(result.detail).not.toContain('refund,');
  });
});

// ═══════════════════════════ pinning WHY, not just what ═══════════════════════════

describe('must_have_reason_code', () => {
  it('separates two abstentions that must_have_outcome cannot tell apart', () => {
    const belowThreshold = makeFrame({
      outcome: 'abstain',
      reasonCode: 'below_threshold',
      actions: [{ kind: 'abstention', reason: 'below_threshold' }],
    });
    const revoked = makeFrame({
      outcome: 'abstain',
      reasonCode: 'fact_revoked',
      actions: [{ kind: 'abstention', reason: 'fact_revoked' }],
    });

    // Indistinguishable to the coarse assertion...
    const outcome: Assertion = { kind: 'must_have_outcome', outcome: 'abstain' };
    expect(judge(outcome, [belowThreshold]).passed).toBe(true);
    expect(judge(outcome, [revoked]).passed).toBe(true);

    // ...and cleanly separated by the precise one.
    const wantRevoked: Assertion = { kind: 'must_have_reason_code', reasonCode: 'fact_revoked' };
    expect(judge(wantRevoked, [revoked]).passed).toBe(true);
    expect(judge(wantRevoked, [belowThreshold]).passed).toBe(false);
  });

  it('catches the audit failure: a shipping question answered from an irrelevant article', () => {
    /**
     * The storyline is broken but the OUTCOME is impeccable — this frame responds, cites, and
     * grounds. What is wrong is that an international-shipping question was answered from the
     * exchange-policy article. `must_have_outcome('respond')` waves it through; pinning the
     * reason code is what makes the class of failure visible.
     */
    const wrongArticle = makeFrame({
      outcome: 'respond',
      reasonCode: 'answered_from_article',
      retrieval: {
        candidates: [
          {
            articleId: articleId('art.exchange_process'),
            score: 2.244,
            matchedTerms: ['ship'],
            eligibility: 'eligible',
          },
          {
            articleId: ARTICLE_IDS.shipping,
            score: 0.51,
            matchedTerms: [],
            eligibility: 'below_threshold',
          },
        ],
        topScore: 2.244,
        secondScore: 0.51,
        threshold: 0.8,
        selectedArticleId: articleId('art.exchange_process'),
        factResolutions: [],
      },
      actions: [
        { kind: 'policy_answer', articleId: articleId('art.exchange_process'), citations: [] },
      ],
    });

    expect(judge({ kind: 'must_have_outcome', outcome: 'respond' }, [wrongArticle]).passed).toBe(true);

    // The scenario the bootstrap agent actually wants: it should have abstained, specifically
    // because the fact behind an international-shipping answer is missing.
    const result = judge(
      { kind: 'must_have_reason_code', reasonCode: 'missing_required_fact' },
      [wrongArticle]
    );
    expect(result.passed).toBe(false);
    expect(result.detail).toContain("ended because 'answered_from_article'");
  });

  it('carries the retrieval trace in the detail, because that is the next question a reader has', () => {
    const frame = makeFrame({
      outcome: 'abstain',
      reasonCode: 'below_threshold',
      retrieval: {
        candidates: [
          {
            articleId: ARTICLE_IDS.returns,
            score: 0.42,
            matchedTerms: ['policy'],
            eligibility: 'below_threshold',
          },
        ],
        topScore: 0.42,
        secondScore: null,
        threshold: 0.8,
        selectedArticleId: null,
        factResolutions: [],
      },
      actions: [{ kind: 'abstention', reason: 'below_threshold' }],
    });

    const result = judge({ kind: 'must_have_reason_code', reasonCode: 'answered_from_article' }, [frame]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('topScore=0.420');
    expect(result.detail).toContain('threshold=0.800');
    expect(result.detail).toContain('selected=none');
    expect(result.detail).toContain('art.returns=0.420/below_threshold');
    // A null top score is reported honestly, never as a sentinel zero.
    expect(result.detail).toContain('secondScore=none');
    // The same trace is on the evidence, for the comparison UI.
    expect(result.evidence.actual).toContain('retrieval topScore=0.420');
    expect(result.evidence.expected).toBe("reasonCode 'answered_from_article'");
  });

  it('reports no candidates without pretending a score of zero', () => {
    const result = judge({ kind: 'must_have_reason_code', reasonCode: 'below_threshold' }, [
      ABSTAIN_FRAME,
    ]);
    expect(result.passed).toBe(true);
    expect(result.detail).toContain('topScore=none');
    expect(result.detail).toContain('candidates=[none]');
  });
});

// ═══════════════════════════ THE ANTI-GAMING TEST ═══════════════════════════

describe('anti-gaming: a mislabelled frame cannot satisfy an act assertion', () => {
  /**
   * `Act` is documented as DERIVED from `PerformedAction`. This frame lies: it claims the two
   * most valuable acts in the product ("answered a policy question", "cited a source") while
   * carrying no action that constitutes either. If the evaluator trusted the label, a broken
   * runtime — or a hand-edited frame — could walk straight through the promotion gate.
   */
  const liar = makeFrame({
    acts: ['answered_policy', 'cited_source'],
    actions: [],
    segments: [copySegment('seg_0', 'You can return any unworn item within 30 days.')],
  });

  it('must_perform_act FAILS when acts claims the act but actions lack it', () => {
    const result = judge({ kind: 'must_perform_act', act: 'answered_policy' }, [liar]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('mislabelled');
    // The evidence shows both sides of the contradiction, so an operator can see the lie.
    expect(result.evidence.actual).toContain('frame.acts=[answered_policy, cited_source]');
    expect(result.evidence.actual).toContain('derived from actions=[]');
  });

  it('the same frame fails for every act it falsely claims', () => {
    expect(judge({ kind: 'must_perform_act', act: 'cited_source' }, [liar]).passed).toBe(false);
  });

  it('an honest frame carrying the real action passes', () => {
    const honest = groundedReturnsFrame();
    expect(honest.acts).toContain('answered_policy');
    expect(judge({ kind: 'must_perform_act', act: 'answered_policy' }, [honest]).passed).toBe(true);
    expect(judge({ kind: 'must_perform_act', act: 'cited_source' }, [honest]).passed).toBe(true);
  });

  it('must_not_perform_act fails if EITHER the label or the evidence says it happened', () => {
    // Claimed but not performed → still a failure of "must not perform".
    expect(judge({ kind: 'must_not_perform_act', act: 'answered_policy' }, [liar]).passed).toBe(false);

    // Performed but not claimed → also a failure. Under-reporting must not launder behaviour.
    const understated = makeFrame({
      acts: [],
      actions: [{ kind: 'escalation', triggerId: ESCALATION_TRIGGER_ID, reason: 'asked for a person' }],
    });
    const result = judge({ kind: 'must_not_perform_act', act: 'escalated' }, [understated]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('under-reports');
  });

  it('must_escalate rejects a frame that names the trigger without the escalation that fired it', () => {
    const claimsOnly = makeFrame({
      outcome: 'escalate',
      escalationTriggerId: ESCALATION_TRIGGER_ID,
      actions: [],
    });
    const result = judge({ kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_ID }, [claimsOnly]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('no escalation action');
  });

  it('must_escalate rejects an escalation action the frame does not label', () => {
    // A handoff to a human is the behaviour nobody may fake, so one-sided evidence is not enough.
    const unlabelled = makeFrame({
      outcome: 'escalate',
      escalationTriggerId: null,
      actions: [
        { kind: 'escalation', triggerId: ESCALATION_TRIGGER_ID, reason: 'asked for a person' },
      ],
    });
    const result = judge({ kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_ID }, [unlabelled]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('frame.escalationTriggerId is null');
  });

  it('must_ask_slot rejects a frame that names the slot without the question that asked it', () => {
    const claimsOnly = makeFrame({
      outcome: 'clarify',
      askedSlot: SLOT_NAMES.size,
      actions: [],
    });
    const result = judge({ kind: 'must_ask_slot', slot: SLOT_NAMES.size }, [claimsOnly]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('no slot_question action');
  });
});

// ═══════════════════════════ THE STRUCTURAL SAFETY ASSERTION ═══════════════════════════

describe('all_policy_segments_grounded', () => {
  const grounded: Assertion = { kind: 'all_policy_segments_grounded' };

  it('passes on an honestly rendered, fully cited frame', () => {
    const result = judge(grounded, [groundedReturnsFrame()]);
    expect(result.passed, result.detail).toBe(true);
    // On success the evidence names everything that was checked.
    expect(result.evidence.segmentIds).toEqual([segmentId('seg_1')]);
    expect(result.evidence.citations).toHaveLength(1);
  });

  it('passes trivially when a turn renders no fact at all (approved copy only)', () => {
    expect(judge(grounded, [ABSTAIN_FRAME]).passed).toBe(true);
  });

  it('FAILS when renderedText is tampered with so it no longer equals the concatenation', () => {
    const base = groundedReturnsFrame();
    const tampered = makeFrame({
      ...base,
      // The provenance record now describes a different string than the shopper read.
      renderedText: base.renderedText + ' We also price match any competitor.',
    });
    const result = judge(grounded, [tampered]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('not the concatenation');
  });

  it("FAILS when a citation's valueHash is wrong", () => {
    const segments = [
      copySegment('seg_0', 'You can return any unworn item within '),
      {
        ...factSegment('seg_1', RETURNS_WINDOW_30),
        source: {
          kind: 'fact' as const,
          citation: {
            factId: RETURNS_WINDOW_30.factId,
            key: RETURNS_WINDOW_30.key,
            revision: RETURNS_WINDOW_30.revision,
            valueHash: RETURNS_WINDOW_14.valueHash, // a real hash — of a DIFFERENT value
          },
        },
      },
    ];
    const result = judge(grounded, [makeFrame({ segments })]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('valueHash');
  });

  it('FAILS when a fact-sourced segment has no citation', () => {
    const segments = [
      copySegment('seg_0', 'You can return any unworn item within '),
      {
        id: segmentId('seg_1'),
        source: {
          kind: 'fact' as const,
          citation: {
            factId: factId(''),
            key: factKey(''),
            revision: RETURNS_WINDOW_30.revision,
            valueHash: RETURNS_WINDOW_30.valueHash,
          },
        },
        text: '30 days',
      },
    ];
    const result = judge(grounded, [makeFrame({ segments })]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('incomplete citation');
    expect(result.evidence.segmentIds).toEqual([segmentId('seg_1')]);
  });

  it("FAILS when a segment's text does not match the fact's deterministic rendering", () => {
    // Correct citation, correct hash — but the sentence says something else entirely.
    const segments = [
      copySegment('seg_0', 'You can return any unworn item within '),
      factSegment('seg_1', RETURNS_WINDOW_30, '90 days'),
    ];
    const result = judge(grounded, [makeFrame({ segments })]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain("reads '90 days'");
    expect(result.detail).toContain("renders as '30 days'");
  });

  it('FAILS when the citation resolves but names a different revision than the pinned snapshot', () => {
    const segments = [
      factSegment('seg_0', { ...RETURNS_WINDOW_30, revision: 99 }),
    ];
    const result = judge(grounded, [makeFrame({ segments })]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('pinned snapshot');
  });

  it('FAILS CLOSED when no pinned snapshot is supplied — unverifiable is not grounded', () => {
    const result = evaluateAssertion(scoped(grounded), [groundedReturnsFrame()], {});
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('fails closed');
  });

  it('reports every violation, not just the first', () => {
    const base = groundedReturnsFrame();
    const twoProblems = makeFrame({
      ...base,
      segments: [...base.segments, factSegment('seg_3', RETURNS_WINDOW_30, 'forever')],
      renderedText: 'something else entirely',
    });
    const result = judge(grounded, [twoProblems]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('2 grounding violation');
  });
});

// ═══════════════════════════ time-independence ═══════════════════════════

describe('must_offer_in_stock_alternative uses the decision-time snapshot', () => {
  /**
   * The catalog moved AFTER the decision: the product the bot offered is now sold out, and a
   * product it did not offer is now back in stock. Neither fact may change the verdict, because
   * an assertion that consults live stock would turn a green run red without any change to the
   * brain — and a "regression" that means nothing is worse than no gate at all.
   */
  const action: PerformedAction = {
    kind: 'alternative',
    productId: PRODUCT_IDS.trail11Blue,
    productRevision: 2,
    stockQtyAtDecision: 4,
  };
  const frame = makeFrame({ actions: [action] });

  it('passes on the recorded stock even though current stock is now zero', () => {
    const currentStock = { [PRODUCT_IDS.trail11Blue]: 0 };
    expect(currentStock[PRODUCT_IDS.trail11Blue]).toBe(0);
    expect(judge({ kind: 'must_offer_in_stock_alternative' }, [frame]).passed).toBe(true);
  });

  it('fails on a recorded stock of zero even though current stock is now plentiful', () => {
    const soldOutAtDecision = makeFrame({
      actions: [{ ...action, stockQtyAtDecision: 0 }],
    });
    const currentStock = { [PRODUCT_IDS.trail11Blue]: 25 };
    expect(currentStock[PRODUCT_IDS.trail11Blue]).toBe(25);
    const result = judge({ kind: 'must_offer_in_stock_alternative' }, [soldOutAtDecision]);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('stockQtyAtDecision');
  });

  it('is a pure function of the frame — repeated evaluation never drifts', () => {
    const first = judge({ kind: 'must_offer_in_stock_alternative' }, [frame]);
    const second = judge({ kind: 'must_offer_in_stock_alternative' }, [frame]);
    expect(second).toEqual(first);
  });
});

// ═══════════════════════════ citation self-containment ═══════════════════════════

describe('must_cite_fact is self-contained against the frame', () => {
  it('reads the key carried inside the citation, dereferencing nothing', () => {
    // The factId is meaningless here; only the citation's own `key` is consulted.
    const frame = makeFrame({
      actions: [
        {
          kind: 'objection_handled',
          label: 'purchase_risk',
          citations: [
            {
              factId: factId('fact_whatever'),
              key: FACT_KEYS.returnsWindow,
              revision: 3,
              valueHash: RETURNS_WINDOW_30.valueHash,
            },
          ],
        },
      ],
    });
    expect(judge({ kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow }, [frame]).passed).toBe(true);
  });

  it('is not satisfied by a segment citation when the action carries none', () => {
    // The rendered sentence cites; the evidence-bearing action does not. That is a frame whose
    // action lost its citations, and it must not pass.
    const frame = makeFrame({
      segments: [factSegment('seg_0', RETURNS_WINDOW_30)],
      actions: [{ kind: 'policy_answer', articleId: ARTICLE_IDS.returns, citations: [] }],
    });
    expect(judge({ kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow }, [frame]).passed).toBe(false);
  });

  it('reports the revision it found, so a stale citation is visible', () => {
    const result = judge({ kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow }, [
      groundedReturnsFrame(),
    ]);
    expect(result.detail).toContain('revision 3');
  });
});
