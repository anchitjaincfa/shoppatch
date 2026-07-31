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
  Playbook,
  PlaybookId,
  SlotName,
} from '@/core/types';
import { COPY_IDS } from './copy';
import { FACT_KEYS } from './facts';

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

export const PLAYBOOKS: Playbook[] = [
  {
    id: PLAYBOOK_IDS.recommendShoes,
    name: 'Recommend running shoes',
    goal: 'Qualify the runner, then recommend a single in-stock pair — or an honest in-stock alternative — without guessing at fit.',
    triggerIntents: [
      'product_recommendation',
      'shoe_recommendation',
      'what_should_i_buy',
      'compare_products',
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
        cues: [
          'size',
          'sizes',
          'sizing',
          'i wear',
          'i am a',
          "i'm a",
          'wear a',
          'us',
          'mens',
          "men's",
          'womens',
          "women's",
          'half size',
          'us size',
        ],
      },
      {
        name: SLOT_NAMES.surface,
        questionCopyId: COPY_IDS.askSurface,
        values: ['road', 'trail', 'track', 'treadmill'],
        cues: [
          'road',
          'roads',
          'pavement',
          'sidewalk',
          'street',
          'streets',
          'asphalt',
          'pavements',
          'trail',
          'trails',
          'singletrack',
          'dirt',
          'mountain',
          'gravel',
          'fire road',
          'track',
          'treadmill',
          'indoors',
        ],
      },
      {
        name: SLOT_NAMES.support,
        questionCopyId: COPY_IDS.askSupport,
        values: ['neutral', 'stability', 'max_cushion'],
        cues: [
          'neutral',
          'stability',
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
          'premium',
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
          'half size',
          'size up',
          'size down',
          'wide feet',
          'narrow feet',
        ],
        requiredFactKey: FACT_KEYS.sizingGuidance,
      },
    ],
    /** ★ Never recommend a shoe without knowing size and surface. */
    requireSlotsBeforeRecommend: [SLOT_NAMES.size, SLOT_NAMES.surface],
    escalationTriggers: [ORDER_PROBLEM, COMPLAINT, LEGAL_OR_CHARGEBACK],
  },

  {
    id: PLAYBOOK_IDS.returnsExchange,
    name: 'Handle a return or exchange',
    goal: 'Establish why the item is coming back and what condition it is in, then state the policy from the approved facts only.',
    triggerIntents: ['return_request', 'exchange_request', 'refund_question', 'returns_policy'],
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
          'how long do i have',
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
          'shipping cost',
          'return shipping',
          'restocking',
          'restocking fee',
          'cost me',
          'free to return',
        ],
        requiredFactKey: FACT_KEYS.returnsExchangeFee,
      },
    ],
    requireSlotsBeforeRecommend: [SLOT_NAMES.returnReason],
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
