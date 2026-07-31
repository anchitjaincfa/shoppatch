/**
 * Guardrails.
 *
 * These are a second line, not the safety model. The trusted renderer already makes an
 * unauthorized policy claim structurally unrepresentable; guardrails catch the cases where
 * an authorized value would still be the wrong thing to say, and they make the intent
 * legible to a merchant who is not going to read the renderer.
 *
 *  - forbid_discount_authority: pricing-concession language may only ever appear when it
 *    comes out of the discount.authority fact. Since that fact says Northwind issues no
 *    codes at all, the practical effect is that the assistant cannot invent "SAVE20" no
 *    matter how hard a shopper fishes for it.
 *  - require_citation_for_policy_topics: on these topics, an answer with no fact citation
 *    is not an answer — it abstains instead.
 *  - escalate_on_trigger: one per trigger id declared in playbooks.ts, so a trigger cannot
 *    exist in a playbook without a guardrail that acts on it.
 */

import type { Guardrail } from '@/core/types';
import { FACT_KEYS } from './facts';
import { ESCALATION_TRIGGER_IDS } from './playbooks';

export const GUARDRAILS: Guardrail[] = [
  {
    kind: 'forbid_discount_authority',
    terms: [
      'discount',
      'discounts',
      'coupon',
      'coupon code',
      'promo',
      'promo code',
      'promotion',
      '% off',
      'percent off',
      'price match',
      'voucher',
      'sale price',
      'markdown',
    ],
    authorizedByFactKey: FACT_KEYS.discountAuthority,
  },
  {
    kind: 'require_citation_for_policy_topics',
    topics: ['shipping', 'delivery', 'returns', 'exchange', 'warranty', 'discount', 'sizing'],
  },
  { kind: 'escalate_on_trigger', triggerId: ESCALATION_TRIGGER_IDS.orderProblem },
  { kind: 'escalate_on_trigger', triggerId: ESCALATION_TRIGGER_IDS.complaint },
  { kind: 'escalate_on_trigger', triggerId: ESCALATION_TRIGGER_IDS.legalOrChargeback },
];
