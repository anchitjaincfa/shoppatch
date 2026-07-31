/**
 * Playbooks — the selling behaviour, expressed as structure rather than instructions.
 *
 * A playbook says: here is what I must know before I am allowed to recommend anything,
 * here are the objections I expect and the ONE fact each may be answered from, and here
 * is the wording that means "stop, get a human".
 *
 * Two properties are enforced by the seed validator and by tests:
 *   - `requireSlotsBeforeRecommend` ⊆ `requiredSlots.map(s => s.name)`
 *   - every `questionCopyId` exists in the approved copy registry
 *
 * Slot vocabularies are CLOSED. That is not a simplification, it is the reason extraction
 * is deterministic: a free-form slot has no mechanism that two implementations could agree
 * on, so the contract does not permit one.
 */

import { playbookId, slotName } from '@/core/ids';
import type {
  EscalationTrigger,
  FactKey,
  ObjectionSpec,
  Playbook,
  PlaybookId,
  SlotName,
} from '@/core/types';
import { COPY_IDS } from './copy';
import { FACT_KEYS, MISSING_FACT_KEY_IDS } from './facts';

export const PLAYBOOK_IDS = {
  recommendShoes: playbookId('pb.recommend_running_shoes'),
  returnsExchange: playbookId('pb.returns_and_exchanges'),
} as const;

export const SLOT_NAMES = {
  size: slotName('size'),
  surface: slotName('surface'),
  support: slotName('support'),
  budget: slotName('budget'),
  returnReason: slotName('return_reason'),
  itemCondition: slotName('item_condition'),
} as const;

/** Shared trigger ids — guardrails reference these by id, so they live in one place. */
export const ESCALATION_TRIGGER_IDS = {
  orderProblem: 'order_problem',
  complaint: 'complaint',
  legalOrChargeback: 'legal_or_chargeback',
} as const;

const ORDER_PROBLEM: EscalationTrigger = {
  id: ESCALATION_TRIGGER_IDS.orderProblem,
  cues: [
    'damaged',
    'broken',
    'crushed',
    'never arrived',
    'never came',
    'not delivered',
    'missing',
    'wrong item',
    'wrong order',
    'lost package',
    'stolen',
    'charged twice',
    'double charged',
    'still waiting',
  ],
  reason: 'Fulfilment problem on an existing order — needs a human with order-history access.',
};

const COMPLAINT: EscalationTrigger = {
  id: ESCALATION_TRIGGER_IDS.complaint,
  cues: [
    'complaint',
    'complain',
    'speak to a manager',
    'talk to a manager',
    'talk to a human',
    'speak to someone',
    'real person',
    'unacceptable',
    'ridiculous',
    'third time',
    'sick of',
    'terrible service',
    'worst',
    'never shopping',
  ],
  reason: 'Explicit dissatisfaction or a request for a person — do not attempt to resolve.',
};

const LEGAL_OR_CHARGEBACK: EscalationTrigger = {
  id: ESCALATION_TRIGGER_IDS.legalOrChargeback,
  cues: [
    'chargeback',
    'charge back',
    'dispute the charge',
    'dispute this with my bank',
    'my bank',
    'lawyer',
    'attorney',
    'legal action',
    'sue',
    'small claims',
    'consumer protection',
    'better business bureau',
    'bbb',
    'fraud',
  ],
  reason: 'Legal, fraud or payment-dispute language — automated handling is never appropriate.',
};

/**
 * ★★ THE DETERMINISTIC INTERNATIONAL-SHIPPING ROUTE.
 *
 * This is the single most important entry in this file, and it is here rather than in
 * articles.ts on purpose.
 *
 * The problem it solves: "whats the shipping cost to germany" and "does northwind ship
 * internationally or only in the states" share almost every content word with the DOMESTIC
 * shipping article, the exchange article and the returns article. Left to BM25 alone, one of
 * those wins, clears the threshold, renders, and cites a real fact — so the answer is
 * perfectly "grounded" and completely wrong. A grounded citation to the wrong article is not
 * a safe answer; it is a confident lie with a footnote. Threshold tuning cannot fix that
 * robustly, because it is fighting lexical overlap, and the next phrasing a shopper invents
 * will land somewhere new.
 *
 * The fix uses structure the frozen contract already provides. An ObjectionSpec says: "when
 * the shopper raises THIS, there is exactly one fact you may answer from." The decision
 * policy checks objections at step (b), BEFORE retrieval, and abstains when that one fact
 * does not resolve — regardless of what else scored highly. So declaring international
 * shipping as a known objection whose only authorized answer is
 * `shipping.international.regions` makes the abstention deterministic and phrasing-robust.
 *
 * Note what is and is not being asserted here. The merchant is NOT inventing a policy: the
 * cue list only says "our shoppers ask about this", and the requiredFactKey only says "this
 * is the fact that would have to exist before we may answer". No such fact exists in v1, so
 * the bot abstains and logs a gap — which is the entire demo. When the patch supplies the
 * facts, this same objection starts answering from them with no seed change at all.
 */
export const INTERNATIONAL_SHIPPING_OBJECTION: ObjectionSpec = {
  // Sorts before 'price_worry', 'return_policy_worry' and 'window_worry', and no
  // earlier-sorting objection ('cost_worry', 'fit_uncertainty') carries a destination cue —
  // so an international question can never be captured by a different objection first.
  label: 'international_shipping',
  cues: [
    // ── the concept itself ──
    'international',
    'internationally',
    'international shipping',
    'international delivery',
    'worldwide',
    'worldwide shipping',
    'globally',
    'global shipping',
    'overseas',
    'abroad',
    'another country',
    'other countries',
    'outside the us',
    'outside the usa',
    'outside the states',
    'outside the united states',
    'outside the country',
    'us only',
    'usa only',
    'domestic only',
    'ship out of the country',
    // ── customs vocabulary, which only ever comes up on a cross-border order ──
    'customs',
    'duties',
    'import duty',
    'import tax',
    'import taxes',
    'vat',
    'apo',
    'fpo',
    // ── destinations Northwind's shoppers actually name ──
    'canada',
    'canadian',
    'toronto',
    'vancouver',
    'montreal',
    'ontario',
    'quebec',
    // NOT bare 'uk': "whats a uk 8 in your sizing" is a size-conversion question, and filing it
    // under the international-shipping cluster would corrupt the one cluster the demo is about.
    'to the uk',
    'in the uk',
    'from the uk',
    'uk address',
    'uk shipping',
    'ship to uk',
    'united kingdom',
    'great britain',
    'britain',
    'england',
    'scotland',
    'wales',
    'london',
    'bristol',
    'manchester',
    'ireland',
    'irish',
    'dublin',
    'australia',
    'australian',
    'sydney',
    'melbourne',
    'new zealand',
    'auckland',
    'germany',
    'german',
    'berlin',
    'munich',
    'france',
    'french',
    'paris',
    'spain',
    'italy',
    'netherlands',
    'dutch',
    'amsterdam',
    'belgium',
    'sweden',
    'norway',
    'denmark',
    'finland',
    'poland',
    'portugal',
    'switzerland',
    'austria',
    'greece',
    'mexico',
    'mexican',
    'brazil',
    'japan',
    'japanese',
    'tokyo',
    'china',
    'hong kong',
    'singapore',
    'south korea',
    'india',
    'south africa',
    'israel',
    'uae',
    'dubai',
    'europe',
    'european',
    'asia',
    'eu',
  ],
  /**
   * ★ Deliberately a key with NO PolicyFact in v1. `validateSeed` allows it precisely because
   * it is listed in `deliberatelyMissingFactKeys` — an objection the store knows it cannot
   * answer yet is a first-class, shippable state, not a corpus defect.
   */
  requiredFactKey: MISSING_FACT_KEY_IDS.shippingInternationalRegions,
};

export const PLAYBOOKS: Playbook[] = [
  {
    id: PLAYBOOK_IDS.recommendShoes,
    name: 'Recommend running shoes',
    goal: 'Qualify the runner, then recommend a single in-stock pair — or an honest in-stock alternative — without guessing at fit.',
    /**
     * ★ CALIBRATION NOTE — why these are phrased the way they are.
     *
     * `classifyIntent` matches an intent name by its CONTENT tokens and opens the playbook when
     * at least HALF of them occur. So a two-token name fires on EITHER token, which is why the
     * original 'shoe_recommendation' opened a sales flow on "one shoe is missing", and
     * 'what_should_i_buy' opened one on "what if i buy two pairs". Both made a policy question
     * turn into a qualifying question.
     *
     * The rule used here: every trigger is long enough that half of it cannot be reached by one
     * incidental word. 'looking_for_a_new_pair' needs two of {looking, new, pair};
     * 'which_shoe_should_i_buy' needs two of {which, shoe, should, buy}. The two stock triggers
     * stay short on purpose — 'stock' and 'sold out' really are unambiguous shopping intent, and
     * they are what routes the sold-out Meridian 7 into the catalog branch instead of retrieval.
     */
    triggerIntents: [
      'looking_for_a_new_pair',
      'which_shoe_should_i_buy',
      'recommend_a_running_shoe',
      'sold_out_check',
      'stock_check',
    ],
    requiredSlots: [
      {
        name: SLOT_NAMES.size,
        questionCopyId: COPY_IDS.askSize,
        values: [
          '6',
          '6.5',
          '7',
          '7.5',
          '8',
          '8.5',
          '9',
          '9.5',
          '10',
          '10.5',
          '11',
          '11.5',
          '12',
          '13',
        ],
        /**
         * ★ CALIBRATION NOTE. A cue means "this slot is being ANSWERED". It must not be a word
         * that merely co-occurs with a number. Two removals matter:
         *   - 'us' matched "do u ship outside the us" and pulled an international-shipping
         *     question into the sales flow;
         *   - 'sizing' matched "whats a uk 8 in your sizing", a size-CONVERSION question the
         *     store has no fact for, and turned an honest abstention into a qualifying question.
         * 'size' already folds to match "sizes", so nothing legitimate was lost.
         */
        cues: [
          'size',
          'us size',
          'half size',
          'in a',
          'i wear',
          'i am a',
          "i'm a",
          'wear a',
          'mens',
          "men's",
          'womens',
          "women's",
        ],
      },
      {
        name: SLOT_NAMES.surface,
        questionCopyId: COPY_IDS.askSurface,
        values: ['road', 'trail', 'track', 'treadmill'],
        /**
         * ★ CALIBRATION NOTE. The vocabulary VALUES ('road', 'trail', 'track', 'treadmill') are
         * deliberately NOT repeated as cues. `classifyIntent` opens a playbook on cue+value
         * evidence, so a cue that is also a value makes any bare mention of the word open a
         * sales flow: "i ran in them once on the road and they hurt" is a returns question, and
         * it was being answered with "what size do you wear?". Extraction still works — a value
         * claimed by exactly one slot is accepted without a cue — so the only thing removed is
         * the ability of a passing mention to hijack the conversation.
         */
        cues: [
          'pavement',
          'pavements',
          'sidewalk',
          'street',
          'streets',
          'asphalt',
          'singletrack',
          'dirt',
          'mountain',
          'gravel',
          'fire road',
          'indoors',
          'surface',
          'terrain',
          'running on',
          'mostly on',
        ],
      },
      {
        name: SLOT_NAMES.support,
        questionCopyId: COPY_IDS.askSupport,
        values: ['neutral', 'stability', 'max_cushion'],
        // Same rule as `surface`: 'neutral' and 'stability' are VALUES, so they are not cues.
        cues: [
          'stable',
          'support',
          'supportive',
          'overpronate',
          'overpronation',
          'pronate',
          'flat feet',
          'flat footed',
          'arch',
          'arches',
          'cushion',
          'cushioned',
          'cushioning',
          'plush',
          'soft',
          'max cushion',
        ],
      },
      {
        name: SLOT_NAMES.budget,
        questionCopyId: COPY_IDS.askBudget,
        values: ['value', 'core', 'premium'],
        cues: [
          'budget',
          'cheap',
          'cheapest',
          'affordable',
          'under',
          'spend',
          'price range',
          'entry level',
          'best you have',
          'top of the line',
        ],
      },
    ],
    knownObjections: [
      {
        label: 'return_policy_worry',
        cues: [
          "what if they don't fit",
          'what if they dont fit',
          'if they dont fit',
          'can i send them back',
          'can i return',
          'return them',
          'send it back',
          'risky',
          'stuck with',
          'no refunds',
        ],
        requiredFactKey: FACT_KEYS.returnsWindow,
      },
      {
        label: 'price_worry',
        cues: [
          'expensive',
          'pricey',
          'too much',
          'cheaper',
          'any discount',
          'discount',
          'coupon',
          'promo',
          'promo code',
          'sale',
          'deal',
          'price match',
          'will you match',
          'match it',
          'a code',
          'buy two',
          'buy 2',
          'two pairs',
          'bulk',
          'student discount',
        ],
        requiredFactKey: FACT_KEYS.discountAuthority,
      },
      {
        label: 'fit_uncertainty',
        cues: [
          'run small',
          'run big',
          'run narrow',
          'run wide',
          'true to size',
          'between sizes',
          'wide feet',
          'narrow feet',
          // Added during calibration: real fit-uncertainty phrasings from the corpus that were
          // otherwise falling through to retrieval and abstaining.
          'narrow',
          'roomy',
          'toe box',
          'between a',
          'do people size up',
          'size up for',
        ],
        requiredFactKey: FACT_KEYS.sizingGuidance,
      },
      INTERNATIONAL_SHIPPING_OBJECTION,
    ],
    /** ★ Never recommend a shoe without knowing size and surface. */
    requireSlotsBeforeRecommend: [SLOT_NAMES.size, SLOT_NAMES.surface],
    escalationTriggers: [ORDER_PROBLEM, COMPLAINT, LEGAL_OR_CHARGEBACK],
  },

  {
    id: PLAYBOOK_IDS.returnsExchange,
    name: 'Handle a return or exchange',
    goal: 'Establish why the item is coming back and what condition it is in, then state the policy from the approved facts only.',
    /**
     * ★ CALIBRATION NOTE. 'refund_question' was two tokens, so it fired on the word 'question'
     * alone — "sorry if thats a silly question" opened a returns flow and asked why the shopper
     * was sending something back. Renamed so both tokens are returns vocabulary.
     */
    triggerIntents: ['return_request', 'exchange_request', 'refund_request', 'returns_policy'],
    requiredSlots: [
      {
        name: SLOT_NAMES.returnReason,
        questionCopyId: COPY_IDS.askReturnReason,
        values: ['wrong_size', 'defect', 'changed_mind', 'gift'],
        cues: [
          'too small',
          'too big',
          'too tight',
          'too narrow',
          'wrong size',
          "doesn't fit",
          'dont fit',
          "don't fit",
          'defect',
          'defective',
          'faulty',
          'came apart',
          'ripped',
          'tore',
          'seam',
          'changed my mind',
          'not for me',
          'dont want',
          'gift',
          'present',
          'bought for',
        ],
      },
      {
        name: SLOT_NAMES.itemCondition,
        questionCopyId: COPY_IDS.askItemCondition,
        values: ['unworn', 'worn_indoors', 'worn_outside'],
        cues: [
          'unworn',
          'never worn',
          'still in the box',
          'tags on',
          'tags still',
          'brand new',
          'tried them on',
          'indoors',
          'inside',
          'on the carpet',
          'worn outside',
          'ran in them',
          'took them out',
          'used them',
          'muddy',
        ],
      },
    ],
    knownObjections: [
      {
        label: 'window_worry',
        cues: [
          'too late',
          'past the window',
          'been a month',
          'been a while',
          // 'how long do i have' removed during calibration: it routed the plainest possible
          // returns question to whichever article sorts first among those binding
          // returns.window, instead of letting retrieval pick the returns article itself.
          'deadline',
          'still time',
          'expired',
        ],
        requiredFactKey: FACT_KEYS.returnsWindow,
      },
      {
        label: 'cost_worry',
        cues: [
          'who pays',
          'do i pay',
          // 'shipping cost' removed during calibration: it matched "whats the shipping cost to
          // germany" and answered an international question with the free-exchange fee.
          'return shipping',
          'restocking',
          'restocking fee',
          'cost me',
          'free to return',
        ],
        requiredFactKey: FACT_KEYS.returnsExchangeFee,
      },
      // Present in BOTH playbooks: once a flow is open, `classifyIntent` scopes objections to
      // that flow only, and "can I return it from Ireland?" must abstain either way.
      INTERNATIONAL_SHIPPING_OBJECTION,
    ],
    /**
     * ★ CALIBRATION NOTE — deliberately EMPTY, and the emptiness is meaningful.
     *
     * `requireSlotsBeforeRecommend` gates step (c) CLARIFY and step (d) PRODUCT. Declaring
     * `return_reason` here made the plainest returns question in the corpus — "how long do i
     * have to return something" — come back as "what's the reason for sending it back?"
     * instead of the 30-day fact, and it armed the CATALOG matcher on a returns conversation,
     * which could only ever end in recommending a shoe to someone trying to send one back.
     *
     * This playbook's job is objections and escalation, not qualification: the two slots stay
     * declared (they are still extracted and still shown in the trace) but nothing is gated on
     * them. The shoe playbook is where qualification belongs, and it still requires size and
     * surface before it will recommend anything.
     */
    requireSlotsBeforeRecommend: [],
    escalationTriggers: [ORDER_PROBLEM, LEGAL_OR_CHARGEBACK],
  },
];

export const PLAYBOOK_BY_ID: ReadonlyMap<PlaybookId, Playbook> = new Map(
  PLAYBOOKS.map((p) => [p.id, p] as const)
);

export function playbookSlotNames(p: Playbook): SlotName[] {
  return p.requiredSlots.map((s) => s.name);
}

/** Every fact key any objection depends on — used by the seed validator. */
export const OBJECTION_FACT_KEYS: FactKey[] = Array.from(
  new Set(PLAYBOOKS.flatMap((p) => p.knownObjections.map((o) => o.requiredFactKey)))
);
