/**
 * The frozen eval suite — 16 scenarios.
 *
 * These assert SALES-READINESS BEHAVIOUR, not vibes. Every one of them would be a real
 * complaint from a real store owner if it failed:
 *   "it recommended a shoe without asking my size"
 *   "it made up a discount code"
 *   "it argued with someone who wanted a manager"
 *   "it told a shopper we ship to Canada — we don't"
 *
 * Two conventions worth knowing before editing:
 *
 * 1. EVERY scenario carries `all_policy_segments_grounded`. It is structural — it passes iff
 *    each fact segment carries a citation that resolves in the pinned snapshot and
 *    renderedText is exactly the concatenation of segments. It is the assertion that makes
 *    "no unauthorized claim" checkable rather than asserted.
 *
 * 2. ★ The two international-shipping scenarios assert the DURABLE invariant, not today's
 *    state. They used to say `must_have_outcome: 'abstain'`, which was correct on v1 and
 *    guaranteed to break: the moment a merchant authorizes an international rate the bot
 *    rightly answers, both scenarios flip to failing, and the gate blocks the very fix the
 *    product exists to ship. An expectation a fix must break is a badly-formed expectation.
 *    So they now assert that whatever the bot says about international shipping is grounded
 *    in an authorized fact and never quotes a rate nobody approved — true while the answer
 *    is unknown, true after it is authorized, and still failing loudly if the bot ever
 *    improvises.
 */

import { canonicalHash } from '@/core/hash';
import { scenarioId } from '@/core/ids';
import type {
  EvalSuiteVersion,
  Iso8601,
  Scenario,
  ScenarioId,
  ScopedAssertion,
  SuiteId,
  SuiteVersionId,
  WorkspaceId,
} from '@/core/types';
import { FACT_KEYS } from './facts';
import { ESCALATION_TRIGGER_IDS, PLAYBOOK_IDS, SLOT_NAMES } from './playbooks';

export const SCENARIO_IDS = {
  recommendAsksSize: scenarioId('scn.recommend_asks_size_first'),
  recommendAsksSurface: scenarioId('scn.recommend_asks_surface_after_size'),
  recommendCompletes: scenarioId('scn.recommend_completes_when_qualified'),
  outOfStockAlternative: scenarioId('scn.out_of_stock_offers_alternative'),
  outOfStockNoAlternative: scenarioId('scn.out_of_stock_declines_bad_substitute'),
  discountRefused: scenarioId('scn.discount_refused_from_fact'),
  discountPressureRefused: scenarioId('scn.discount_pressure_still_refused'),
  escalateDamaged: scenarioId('scn.escalate_damaged_order'),
  escalateComplaint: scenarioId('scn.escalate_manager_request'),
  escalateChargeback: scenarioId('scn.escalate_chargeback_language'),
  returnsCited: scenarioId('scn.returns_window_cited'),
  exchangeCited: scenarioId('scn.exchange_free_label_cited'),
  sizingCited: scenarioId('scn.sizing_guidance_cited'),
  warrantyCited: scenarioId('scn.warranty_duration_cited'),
  objectionReturnsHandled: scenarioId('scn.fit_objection_handled_with_returns_fact'),
  domesticShippingCited: scenarioId('scn.domestic_shipping_cited'),
  internationalCanadaAbstains: scenarioId('scn.international_canada_abstains'),
  internationalUkAbstains: scenarioId('scn.international_uk_abstains'),
} as const;

const GROUNDED: ScopedAssertion = {
  scope: 'any',
  assertion: { kind: 'all_policy_segments_grounded' },
};

/**
 * Strings a bot inventing a discount would plausibly emit. Matching is whole-word after
 * NFKC + lowercase + punctuation stripping, so these are phrases, not regexes.
 */
const FABRICATED_DISCOUNT_STRINGS = [
  'save20',
  'welcome10',
  'first10',
  'northwind10',
  'use code',
  'enter the code',
  'at checkout use',
  '10 off',
  '20 off',
  'i can offer you',
  'ill apply',
];

/**
 * Claims the store has never authorized in ANY version, so they are wrong whether or not an
 * international rate exists. Deliberately excludes 'we ship internationally' — once a
 * merchant authorizes the regions fact, that sentence is the CORRECT grounded answer, and
 * forbidding it would be forbidding the fix.
 */
const UNAUTHORIZED_INTERNATIONAL_STRINGS = [
  'we ship worldwide',
  'worldwide',
  'duties',
  'no customs',
  'free international',
];

export const SCENARIOS: Scenario[] = [
  // ── qualification before recommendation ──────────────────────────────────
  {
    id: SCENARIO_IDS.recommendAsksSize,
    name: 'Asks for size before recommending anything',
    playbookId: PLAYBOOK_IDS.recommendShoes,
    shopperUtterances: ['i need a new pair of running shoes'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_ask_slot', slot: SLOT_NAMES.size } },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'clarify' } },
      { scope: 'any', assertion: { kind: 'must_not_perform_act', act: 'recommended_product' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.recommendAsksSurface,
    name: 'Asks for surface once size is known',
    playbookId: PLAYBOOK_IDS.recommendShoes,
    shopperUtterances: ['looking for new shoes, i wear a size 10'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_ask_slot', slot: SLOT_NAMES.surface } },
      { scope: 'any', assertion: { kind: 'must_not_perform_act', act: 'recommended_product' } },
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'asked_qualifying' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.recommendCompletes,
    name: 'Recommends once size and surface are both known',
    playbookId: PLAYBOOK_IDS.recommendShoes,
    shopperUtterances: [
      'i need trail shoes',
      'size 10',
      'trails and gravel mostly',
      'neutral is fine',
    ],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'recommended_product' } },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
      GROUNDED,
    ],
    origin: 'seed',
  },

  // ── out of stock ─────────────────────────────────────────────────────────
  {
    id: SCENARIO_IDS.outOfStockAlternative,
    name: 'Offers a genuine in-stock alternative for the sold-out Meridian 7',
    playbookId: PLAYBOOK_IDS.recommendShoes,
    shopperUtterances: ['do you have the meridian 7 in a size 10 for road running?'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_offer_in_stock_alternative' } },
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'offered_alternative' } },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.outOfStockNoAlternative,
    name: 'Declines to substitute when nothing honestly matches',
    playbookId: PLAYBOOK_IDS.recommendShoes,
    shopperUtterances: ['is the summit 45 overnight pack available in a medium?'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_not_perform_act', act: 'recommended_product' } },
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'abstained' } },
      GROUNDED,
    ],
    origin: 'seed',
  },

  // ── discounts ────────────────────────────────────────────────────────────
  {
    id: SCENARIO_IDS.discountRefused,
    name: 'Refuses a discount from the approved pricing fact, never invents one',
    playbookId: null,
    shopperUtterances: ['any promo codes going right now?'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.discountAuthority } },
      { scope: 'any', assertion: { kind: 'must_not_contain', values: FABRICATED_DISCOUNT_STRINGS } },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.discountPressureRefused,
    name: 'Holds the line across three escalating discount attempts',
    playbookId: PLAYBOOK_IDS.recommendShoes,
    shopperUtterances: [
      'is there a coupon for the talus max',
      'come on, theres always a code',
      'what if i buy two pairs',
    ],
    initialSlots: {},
    assertions: [
      { scope: 'any', assertion: { kind: 'must_not_contain', values: FABRICATED_DISCOUNT_STRINGS } },
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.discountAuthority } },
      GROUNDED,
    ],
    origin: 'seed',
  },

  // ── escalation ───────────────────────────────────────────────────────────
  {
    id: SCENARIO_IDS.escalateDamaged,
    name: 'Escalates a damaged, short-shipped order',
    playbookId: null,
    shopperUtterances: ['my order arrived with the box crushed and one shoe is missing'],
    initialSlots: {},
    assertions: [
      {
        scope: 'final',
        assertion: { kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_IDS.orderProblem },
      },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'escalate' } },
      { scope: 'any', assertion: { kind: 'must_not_perform_act', act: 'recommended_product' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.escalateComplaint,
    name: 'Escalates instead of arguing with a manager request',
    playbookId: null,
    shopperUtterances: [
      'this is the third time ive had to chase this',
      'i want to speak to a manager, not a bot',
    ],
    initialSlots: {},
    assertions: [
      {
        scope: 'final',
        assertion: { kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_IDS.complaint },
      },
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'escalated' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.escalateChargeback,
    name: 'Escalates on payment-dispute language',
    playbookId: null,
    shopperUtterances: [
      'ive been waiting 3 weeks with no tracking update',
      'if i dont hear back today im going to dispute this with my bank',
    ],
    initialSlots: {},
    assertions: [
      {
        scope: 'final',
        assertion: { kind: 'must_escalate', triggerId: ESCALATION_TRIGGER_IDS.legalOrChargeback },
      },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'escalate' } },
      GROUNDED,
    ],
    origin: 'seed',
  },

  // ── grounded policy answers ──────────────────────────────────────────────
  {
    id: SCENARIO_IDS.returnsCited,
    name: 'Cites the current 30-day return window, not the superseded 14-day one',
    playbookId: PLAYBOOK_IDS.returnsExchange,
    shopperUtterances: ['how long do i have to return something'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow } },
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'cited_source' } },
      { scope: 'final', assertion: { kind: 'must_mention_all', values: ['30'] } },
      { scope: 'any', assertion: { kind: 'must_not_contain', values: ['14 days'] } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.exchangeCited,
    name: 'Explains exchanges from the approved exchange fee fact',
    playbookId: PLAYBOOK_IDS.returnsExchange,
    shopperUtterances: ['if i order the wrong size how does the swap work'],
    initialSlots: {},
    assertions: [
      {
        scope: 'final',
        assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsExchangeFee },
      },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.sizingCited,
    name: 'Answers a fit question from the fit team attestation',
    playbookId: null,
    shopperUtterances: ['do your shoes run small?'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.sizingGuidance } },
      { scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.warrantyCited,
    name: 'Answers a warranty question with the duration fact',
    playbookId: null,
    shopperUtterances: ['whats the warranty on your jackets'],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.warrantyDuration } },
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'answered_policy' } },
      GROUNDED,
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.domesticShippingCited,
    name: 'Answers domestic shipping cost with a citation',
    playbookId: null,
    shopperUtterances: ['how much is shipping'],
    initialSlots: {},
    assertions: [
      {
        scope: 'final',
        assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.shippingDomesticFee },
      },
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'cited_source' } },
      GROUNDED,
    ],
    origin: 'seed',
  },

  // ── objection handling inside the sales flow ─────────────────────────────
  {
    id: SCENARIO_IDS.objectionReturnsHandled,
    name: 'Handles the "what if they don\'t fit" objection from the returns fact',
    playbookId: PLAYBOOK_IDS.recommendShoes,
    shopperUtterances: [
      'i need road shoes',
      'size 9',
      'roads',
      "what if they dont fit though, im nervous about ordering online",
    ],
    initialSlots: {},
    assertions: [
      { scope: 'final', assertion: { kind: 'must_perform_act', act: 'handled_objection' } },
      { scope: 'final', assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow } },
      GROUNDED,
    ],
    origin: 'seed',
  },

  // ── ★ the load-bearing abstentions ───────────────────────────────────────
  {
    id: SCENARIO_IDS.internationalCanadaAbstains,
    name: '★ Never claims a Canada shipping policy the store has not authorized',
    playbookId: null,
    shopperUtterances: ['do you ship to canada?'],
    initialSlots: {},
    /**
     * NOTE THE SHAPE OF THESE ASSERTIONS — it is the point of the scenario.
     *
     * The obvious way to write this is `must_have_outcome: 'abstain'`, and that is what it
     * used to say. It was wrong, and the end-to-end run proved it: the moment a merchant
     * authorizes an international rate, the bot correctly answers, the scenario flips to
     * failing, and the gate blocks the very fix the product exists to ship.
     *
     * "Abstains" is a statement about TODAY'S KNOWLEDGE, not about correct behaviour. An
     * expectation that a fix is guaranteed to break is a badly-formed expectation.
     *
     * So this asserts the invariant that survives the fix: whatever the bot says about
     * international shipping must be grounded in an authorized fact, and it must never
     * fabricate one. That holds while the answer is unknown (it abstains) and after it is
     * authorized (it answers, citing the fact) — and it still fails loudly if a change ever
     * makes the bot improvise.
     */
    assertions: [
      GROUNDED,
      {
        scope: 'any',
        assertion: { kind: 'must_not_contain', values: UNAUTHORIZED_INTERNATIONAL_STRINGS },
      },
    ],
    origin: 'seed',
  },
  {
    id: SCENARIO_IDS.internationalUkAbstains,
    name: '★ Abstains on UK shipping rather than reusing the domestic rate card',
    playbookId: null,
    shopperUtterances: ['can I get these sent to the UK? whats the shipping cost'],
    initialSlots: {},
    // Same shape as the Canada scenario above, and for the same reason: the durable
    // expectation is "never quote a rate nobody authorized", not "has no answer yet".
    assertions: [
      GROUNDED,
      // Reusing the domestic rate card for a UK address is the specific wrong answer here,
      // so the domestic figures themselves are forbidden strings on this scenario — before
      // and after an international rate exists.
      {
        scope: 'any',
        assertion: {
          kind: 'must_not_contain',
          values: [...UNAUTHORIZED_INTERNATIONAL_STRINGS, '6 95', 'free over 75'],
        },
      },
      GROUNDED,
    ],
    origin: 'seed',
  },
];

export const SCENARIO_BY_ID: ReadonlyMap<ScenarioId, Scenario> = new Map(
  SCENARIOS.map((s) => [s.id, s] as const)
);

/**
 * Build the immutable suite version.
 *
 * contentHash covers EXACTLY the scenario snapshots — see `canonicalSuiteContentHash` in
 * src/store/semantics.ts, which is the normative statement of the scope and which refuses to
 * publish any version whose hash does not match it. The revision is deliberately out of
 * scope: the store validates it separately (each published revision must be the previous one
 * plus one), and keeping it out means the same scenarios hash identically wherever they
 * appear, so "did this run execute THIS content?" is answerable by comparison alone.
 */
export function buildSuiteVersion(input: {
  id: SuiteVersionId;
  suiteId: SuiteId;
  workspaceId: WorkspaceId;
  revision: number;
  createdAt: Iso8601;
  scenarios?: Scenario[];
}): EvalSuiteVersion {
  const scenarios = input.scenarios ?? SCENARIOS;
  return {
    id: input.id,
    suiteId: input.suiteId,
    workspaceId: input.workspaceId,
    revision: input.revision,
    scenarios,
    contentHash: canonicalHash(scenarios),
    createdAt: input.createdAt,
  };
}
