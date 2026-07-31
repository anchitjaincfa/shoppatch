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
    /**
     * ★ CALIBRATION NOTE — these terms are OFFER-SHAPED on purpose.
     *
     * The guardrail matches assembled segment text and cannot read negation, so the original
     * bare terms ('discount', 'promo', 'promotion') fired on Northwind's own REFUSAL —
     * "Northwind does not issue discount or promotional codes …" — and blocked the one answer
     * the merchant actually authorized. Every discount question in the corpus came back as
     * "I've flagged it for the team", which reads as evasive rather than principled, and the
     * frozen eval suite (scn.discount_refused_from_fact) requires the opposite: respond, and
     * cite discount.authority.
     *
     * Each term below is a phrase that can only appear in an OFFER, never in a refusal. Note
     * that '% off' was also removed because the tokenizer strips '%', leaving the bare word
     * 'off' — which would have fired on any sentence containing "off".
     */
    kind: 'forbid_discount_authority',
    terms: [
      'coupon',
      'coupon code',
      'promo code',
      'discount code',
      'voucher',
      'percent off',
      'price match',
      'we can match',
      'sale price',
      'markdown',
      'use code',
      'use the code',
      'enter the code',
      'apply the code',
      'at checkout use',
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
