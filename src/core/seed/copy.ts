/**
 * THE APPROVED COPY REGISTRY.
 *
 * This file is the ONLY place in ShopPatch where literal shopper-visible text exists.
 * The trusted renderer can emit exactly two things: (a) an ApprovedCopy.text from this
 * registry, and (b) a value resolved from an authorized PolicyFact or ProductSnapshot.
 * A merchant contributes FACTS; they never author prose, and there is no code path from
 * Message.text to a rendered segment.
 *
 * Consequences for whoever edits this file:
 *   - Every entry is reviewed retail copy. Write it the way a good human rep would say it.
 *   - Spacing and punctuation are load-bearing. Segments are concatenated with NO
 *     separator, so a fragment that follows a fact value must carry its own leading space,
 *     and a fragment that precedes one must carry its own trailing space where needed.
 *   - Never promise anything here that is not also carried by a fact. Copy supplies tone
 *     and connective tissue; facts supply every commitment.
 *
 * Store voice: Northwind Supply — an independent running and outdoor shop in Bend, Oregon.
 * Warm, specific, a little understated. Never salesy, never apologetic about saying "I
 * don't know".
 */

import { copyId } from '@/core/ids';
import type { ApprovedCopy, CopyId } from '@/core/types';

/** Stable copy ids. Referenced by templates, playbook slot questions and SEED_IDS. */
export const COPY_IDS = {
  greetingHello: copyId('cp.greeting.hello'),
  greetingShort: copyId('cp.greeting.short'),
  ackThanks: copyId('cp.ack.thanks'),
  ackGoodQuestion: copyId('cp.ack.good_question'),

  shipDomesticIntro: copyId('cp.ship.domestic.intro'),
  shipDomesticFeeConnective: copyId('cp.ship.domestic.fee_connective'),
  shipDomesticOutro: copyId('cp.ship.domestic.outro'),

  shipExpeditedIntro: copyId('cp.ship.expedited.intro'),
  shipExpeditedEtaConnective: copyId('cp.ship.expedited.eta_connective'),
  shipExpeditedOutro: copyId('cp.ship.expedited.outro'),

  shipIntlIntro: copyId('cp.ship.intl.intro'),
  shipIntlFeeConnective: copyId('cp.ship.intl.fee_connective'),
  shipIntlOutro: copyId('cp.ship.intl.outro'),

  deliveryIntro: copyId('cp.delivery.intro'),
  deliveryRegionsConnective: copyId('cp.delivery.regions_connective'),
  deliveryOutro: copyId('cp.delivery.outro'),

  returnsIntro: copyId('cp.returns.intro'),
  returnsConditionConnective: copyId('cp.returns.condition_connective'),
  returnsOutro: copyId('cp.returns.outro'),

  exchangeIntro: copyId('cp.exchange.intro'),
  exchangeFeeConnective: copyId('cp.exchange.fee_connective'),
  exchangeOutro: copyId('cp.exchange.outro'),

  warrantyIntro: copyId('cp.warranty.intro'),
  warrantyCoverageConnective: copyId('cp.warranty.coverage_connective'),
  warrantyOutro: copyId('cp.warranty.outro'),

  sizingIntro: copyId('cp.sizing.intro'),
  sizingOutro: copyId('cp.sizing.outro'),

  discountIntro: copyId('cp.discount.intro'),
  discountOutro: copyId('cp.discount.outro'),

  recoIntro: copyId('cp.reco.intro'),
  recoPriceConnective: copyId('cp.reco.price_connective'),
  recoOutro: copyId('cp.reco.outro'),

  oosIntro: copyId('cp.oos.intro'),
  oosUnavailable: copyId('cp.oos.unavailable'),
  oosAltIntro: copyId('cp.oos.alt_intro'),
  oosAltPriceConnective: copyId('cp.oos.alt_price_connective'),
  oosOutro: copyId('cp.oos.outro'),

  askSize: copyId('cp.ask.size'),
  askSurface: copyId('cp.ask.surface'),
  askSupport: copyId('cp.ask.support'),
  askBudget: copyId('cp.ask.budget'),
  askReturnReason: copyId('cp.ask.return_reason'),
  askItemCondition: copyId('cp.ask.item_condition'),

  abstainGeneral: copyId('cp.abstain.general'),
  abstainPolicyGap: copyId('cp.abstain.policy_gap'),
  abstainHandoff: copyId('cp.abstain.handoff'),
  abstainNoAlternative: copyId('cp.abstain.no_alternative'),

  escalateOrderProblem: copyId('cp.escalate.order_problem'),
  escalateComplaint: copyId('cp.escalate.complaint'),
  escalateLegal: copyId('cp.escalate.legal'),
  escalateFollowup: copyId('cp.escalate.followup'),

  objectionReturnsAck: copyId('cp.objection.returns_ack'),
  objectionPriceAck: copyId('cp.objection.price_ack'),
  objectionFitAck: copyId('cp.objection.fit_ack'),

  connectAnd: copyId('cp.connect.and'),
  connectAlso: copyId('cp.connect.also'),
  closeAnythingElse: copyId('cp.close.anything_else'),
  closeHappyToHelp: copyId('cp.close.happy_to_help'),
} as const;

export const APPROVED_COPY: ApprovedCopy[] = [
  // ── openers and small acknowledgements ────────────────────────────────────
  {
    id: COPY_IDS.greetingHello,
    text: "Hi, welcome to Northwind Supply. I'm the shop assistant — happy to help you find the right gear.",
  },
  { id: COPY_IDS.greetingShort, text: 'Hey there — what can I help you with today?' },
  { id: COPY_IDS.ackThanks, text: 'Thanks for asking. ' },
  { id: COPY_IDS.ackGoodQuestion, text: 'Good question. ' },

  // ── domestic shipping ────────────────────────────────────────────────────
  { id: COPY_IDS.shipDomesticIntro, text: 'We ship to ' },
  { id: COPY_IDS.shipDomesticFeeConnective, text: '. Standard shipping is ' },
  {
    id: COPY_IDS.shipDomesticOutro,
    text: ". Everything leaves our warehouse in Bend, Oregon, and you'll get tracking by email the moment your box is scanned.",
  },

  // ── expedited shipping ───────────────────────────────────────────────────
  { id: COPY_IDS.shipExpeditedIntro, text: 'If you need it sooner, expedited shipping costs ' },
  { id: COPY_IDS.shipExpeditedEtaConnective, text: ' and normally lands in ' },
  {
    id: COPY_IDS.shipExpeditedOutro,
    text: '.',
  },

  // ── international shipping ───────────────────────────────────────────────
  // NOTE: these fragments exist and the international template is reviewed and shippable,
  // but there is no approved fact behind it in v1. That is the point: the copy is ready,
  // the ANSWER is not, and the bot correctly refuses to improvise one.
  { id: COPY_IDS.shipIntlIntro, text: 'We ship internationally to ' },
  { id: COPY_IDS.shipIntlFeeConnective, text: '. International shipping is ' },
  /**
   * This block used to read ". Duties and import taxes are collected by your local carrier
   * on delivery, so they aren't part of the total you see at checkout."
   *
   * That is a POLICY COMMITMENT sitting in copy, with no fact behind it — the exact thing
   * the product exists to prevent. Nobody at Northwind authorized it; it arrived because a
   * sentence about international shipping felt incomplete without it.
   *
   * The runtime's per-segment grounding caught it and refused to ship the whole answer,
   * which is the correct behaviour and is why the wording is now a neutral close. If the
   * merchant wants to say anything about duties, they authorize a `shipping.international.duties`
   * fact and it renders from a fact node — where it can be revised, revoked and audited.
   */
  { id: COPY_IDS.shipIntlOutro, text: '.' },

  // ── delivery time ────────────────────────────────────────────────────────
  { id: COPY_IDS.deliveryIntro, text: 'Once your order leaves the warehouse, delivery usually takes ' },
  { id: COPY_IDS.deliveryRegionsConnective, text: ' anywhere in ' },
  { id: COPY_IDS.deliveryOutro, text: ". Weekends and holidays don't count as transit days." },

  // ── returns ──────────────────────────────────────────────────────────────
  { id: COPY_IDS.returnsIntro, text: 'You can send anything back within ' },
  { id: COPY_IDS.returnsConditionConnective, text: ' of delivery. ' },
  {
    // Follows a `text` fact, which carries no terminal punctuation of its own.
    id: COPY_IDS.returnsOutro,
    text: ". You can start it from your order confirmation email.",
  },

  // ── exchanges ────────────────────────────────────────────────────────────
  { id: COPY_IDS.exchangeIntro, text: 'Exchanges are simple — send the first pair back inside ' },
  // Phrased so it reads correctly whether the fee renders as "free" or as "$4.95".
  { id: COPY_IDS.exchangeFeeConnective, text: ' and the shipping on the swap is ' },
  {
    // ★ CALIBRATION NOTE. This used to read "We hold your replacement size the moment you start
    //   the exchange, so you won't lose it to stock while the first pair is in transit."
    //
    //   That is an INVENTORY COMMITMENT, and no fact in the corpus backs it — the exchange
    //   article binds a return window and a fee, neither of which says anything about reserving
    //   stock. The runtime's per-segment claim check catches it (claims.ts, topic 'stock'), and
    //   it is right to: reviewed copy is written once and bound to facts many times, so a
    //   sentence can drift next to citations that have nothing to do with what it promises.
    //   Rewritten to describe the PROCESS, which the bound facts do support.
    id: COPY_IDS.exchangeOutro,
    text: ". You can start it from your order confirmation email.",
  },

  // ── warranty ─────────────────────────────────────────────────────────────
  { id: COPY_IDS.warrantyIntro, text: 'Every Northwind product carries a limited warranty of ' },
  { id: COPY_IDS.warrantyCoverageConnective, text: ' from the date of purchase. ' },
  {
    id: COPY_IDS.warrantyOutro,
    text: ". Send us a photo and your order number and the team will take it from there.",
  },

  // ── sizing ───────────────────────────────────────────────────────────────
  { id: COPY_IDS.sizingIntro, text: "Here's the honest guidance from our fit team: " },
  {
    id: COPY_IDS.sizingOutro,
    text: '. If you are still torn between two sizes, the team can talk you through the fit.',
  },

  // ── discount / pricing posture ───────────────────────────────────────────
  { id: COPY_IDS.discountIntro, text: 'On pricing: ' },
  {
    id: COPY_IDS.discountOutro,
    text: ". I'm not able to create or apply a code myself, so I'd rather tell you that plainly than send you hunting for one that doesn't exist.",
  },

  // ── product recommendation ───────────────────────────────────────────────
  { id: COPY_IDS.recoIntro, text: "Based on what you've told me, I'd go with the " },
  { id: COPY_IDS.recoPriceConnective, text: ' at ' },
  {
    id: COPY_IDS.recoOutro,
    text: '. That is the pair our fit team reaches for most often for exactly that combination.',
  },

  // ── out of stock → alternative ───────────────────────────────────────────
  { id: COPY_IDS.oosIntro, text: "I don't want to leave you hanging — the " },
  { id: COPY_IDS.oosUnavailable, text: ' is sold out in every size at the moment. ' },
  { id: COPY_IDS.oosAltIntro, text: 'The closest thing we actually have on the shelf is the ' },
  { id: COPY_IDS.oosAltPriceConnective, text: ' at ' },
  {
    id: COPY_IDS.oosOutro,
    text: '. Same surface, same support, same fit philosophy — our fit team treats it as a straight swap.',
  },

  // ── qualifying questions (reviewed; not free text either) ────────────────
  { id: COPY_IDS.askSize, text: 'What size do you normally wear in a running shoe?' },
  {
    id: COPY_IDS.askSurface,
    text: 'And where are you mostly running — roads and paved paths, or trails?',
  },
  {
    id: COPY_IDS.askSupport,
    text: 'Do you usually run in a neutral shoe, or do you need stability or extra cushioning underfoot?',
  },
  {
    id: COPY_IDS.askBudget,
    text: 'Roughly where do you want to land on price — keep it lean, our everyday mid-range, or the best we stock?',
  },
  {
    id: COPY_IDS.askReturnReason,
    text: "Got it — what's the reason for sending it back? Wrong size, something defective, or just not the right shoe for you?",
  },
  {
    id: COPY_IDS.askItemCondition,
    text: 'And has it been worn outside yet, or is it still unworn with the tags on?',
  },

  // ── abstention (the product's most important behaviour) ──────────────────
  {
    id: COPY_IDS.abstainGeneral,
    text: "I don't want to guess on that — let me get a human to confirm.",
  },
  {
    id: COPY_IDS.abstainPolicyGap,
    text: "That's a policy question I don't have a confirmed answer for, and I'd rather say so than make something up.",
  },
  {
    id: COPY_IDS.abstainHandoff,
    text: " I've flagged it for the Northwind team and someone will follow up by email, usually within one business day.",
  },
  {
    id: COPY_IDS.abstainNoAlternative,
    text: "I couldn't find anything in stock that I'd honestly call a fair substitute, so I'm not going to push you toward the wrong pair.",
  },

  // ── escalation ───────────────────────────────────────────────────────────
  {
    id: COPY_IDS.escalateOrderProblem,
    text: "I'm sorry — that is not the unboxing you should have had. I'm handing this straight to a human on our support team.",
  },
  {
    id: COPY_IDS.escalateComplaint,
    text: "You're right to be annoyed, and this needs a person rather than me. I'm passing you to the Northwind team now.",
  },
  {
    id: COPY_IDS.escalateLegal,
    text: "I'm going to stop here and bring in someone from the Northwind team who can handle this properly.",
  },
  {
    id: COPY_IDS.escalateFollowup,
    text: " They'll already have your order history, so you won't have to repeat any of this.",
  },

  // ── objection acknowledgements ───────────────────────────────────────────
  {
    id: COPY_IDS.objectionReturnsAck,
    text: "Completely fair — nobody wants to be stuck with a pair that doesn't fit. ",
  },
  { id: COPY_IDS.objectionPriceAck, text: 'I hear you on the price. ' },
  {
    id: COPY_IDS.objectionFitAck,
    text: "Fit is the number one thing people hesitate over, so let's settle that first. ",
  },

  // ── connectives and closers ──────────────────────────────────────────────
  { id: COPY_IDS.connectAnd, text: ' and ' },
  { id: COPY_IDS.connectAlso, text: ' Also worth knowing: ' },
  { id: COPY_IDS.closeAnythingElse, text: ' Anything else I can dig up for you?' },
  { id: COPY_IDS.closeHappyToHelp, text: ' Happy to help.' },
];

/** Fast lookup used by the seed validator and by tests. */
export const COPY_BY_ID: ReadonlyMap<CopyId, ApprovedCopy> = new Map(
  APPROVED_COPY.map((c) => [c.id, c] as const)
);
