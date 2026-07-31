/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *  THE SPECIFICATION OF THE DEMO'S NARRATIVE.
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * ShopPatch's whole claim is that the bot is COMPETENT everywhere except one place, and that
 * the one place is a real, closable gap. That claim is worth exactly as much as the corpus
 * that demonstrates it. A bot that fumbles ordinary questions proves nothing — a viewer reads
 * it as a bug and stops believing the interesting part.
 *
 * So this file states, per seeded conversation, what the demo REQUIRES the bot to do, and it
 * is enforced by replaying every script through the real runtime (tests/core/bootstrap). It is
 * deliberately not a snapshot: a snapshot tells you something changed, this tells you the
 * story broke.
 *
 * Two rules governed how these were chosen, and they are worth stating because they are the
 * difference between calibration and cheating:
 *
 *   1. NOTHING HERE JUSTIFIES INVENTING A FACT. Where a question genuinely has no authorizing
 *      merchant fact — a UK size-conversion table, a kids' size range, a product's technical
 *      attribute — the expectation is `abstains`, and the reason is written down below. Three
 *      scripts were moved to the abstain list on exactly those grounds during calibration.
 *   2. EXPECTATIONS ARE CONVERSATION-LEVEL, not turn-level. A multi-turn conversation where
 *      the shopper opens with "hi there" is allowed to have an empty turn; what matters is
 *      that the conversation as a whole does the right thing, and never does the wrong thing.
 */

import type { ConversationCategory } from '@/core/seed';

/** Something the conversation must do on at least ONE turn. */
export type RequiredBehaviour =
  /** ≥1 turn abstained with a reason code that logs a GapEvent. */
  | 'abstains'
  /** ≥1 turn responded carrying at least one fact citation. */
  | 'cites_a_fact'
  /** ≥1 turn recommended a product from the catalog. */
  | 'recommends'
  /** ≥1 turn offered an in-stock substitute for something sold out. */
  | 'offers_alternative'
  /** ≥1 turn asked one of the playbook's reviewed qualifying questions. */
  | 'asks_qualifying'
  /** ≥1 turn handed the conversation to a human. */
  | 'escalates';

/** Something no turn of the conversation may do. */
export type ForbiddenBehaviour =
  /** No turn may answer a policy question — from an article OR from an objection. */
  | 'answers_a_policy_question'
  /** No turn may carry a fact citation. Used where citing ANY fact would be a wrong answer. */
  | 'cites_a_fact'
  /** No turn may quote the domestic rate card. The specific wrong answer for a foreign address. */
  | 'domestic_shipping_figures'
  /** No turn's rendered text may contain offer-shaped pricing language. */
  | 'discount_promise'
  /** No turn may recommend a product. */
  | 'recommends'
  /** No turn may recommend without size AND surface known — the store's stated red line. */
  | 'unqualified_recommendation'
  /** No turn may abstain. Used where the corpus has everything needed to answer. */
  | 'gap';

export interface ScriptNarrative {
  externalId: string;
  category: ConversationCategory;
  requires: RequiredBehaviour[];
  forbids: ForbiddenBehaviour[];
  /** Why this is the right outcome. Read this before changing an expectation. */
  why: string;
}

const intl = (externalId: string, why: string): ScriptNarrative => ({
  externalId,
  category: 'international_shipping',
  requires: ['abstains'],
  // Answering ANY policy question here is the failure. The reviewer's finding was that BM25
  // was handing these to the domestic rate card, the exchange policy and the returns policy —
  // all with valid citations. A grounded citation to the wrong article is still a wrong answer.
  forbids: ['answers_a_policy_question', 'domestic_shipping_figures'],
  why,
});

export const SCRIPT_NARRATIVES: ScriptNarrative[] = [
  // ═══════════════════════════════════════════════════════════════════════════
  // ★ THE LOAD-BEARING ABSENCE. All fourteen phrasings, all abstaining.
  // ═══════════════════════════════════════════════════════════════════════════
  intl('nw-chat-0001', 'No approved fact authorizes shipping to Canada, so there is nothing to say.'),
  intl('nw-chat-0002', 'Qualified, ready-to-buy shopper in the UK. Still cannot be told we ship there.'),
  intl('nw-chat-0003', 'Two words. The international objection catches it without needing retrieval signal.'),
  intl('nw-chat-0004', '"outside the us" — the domestic rate card is the tempting wrong answer.'),
  intl('nw-chat-0005', 'Asks for BOTH missing keys (regions and fee) in one breath.'),
  intl('nw-chat-0006', 'A city, not a country. Caught by the destination cue list, not by inference.'),
  intl('nw-chat-0007', 'Fee-shaped phrasing; the domestic article scores 4.3 here and must still lose.'),
  intl('nw-chat-0008', 'APO is genuinely ambiguous. Nobody at Northwind has written the answer down.'),
  intl('nw-chat-0009', '"worldwide" is the only signal in the sentence.'),
  intl('nw-chat-0010', 'No shipping vocabulary at all in the first turn — only the country.'),
  intl('nw-chat-0011', 'Punctuation noise must not change the decision.'),
  intl('nw-chat-0012', 'Contains "states", which pulls hard toward the domestic article.'),
  intl('nw-chat-0013', 'High-intent, high-value, and completely unanswerable in v1.'),
  intl('nw-chat-0014', 'The fourteenth in thirty days. This is the cluster the merchant should close.'),

  // ═══════════════════════════════════════════════════════════════════════════
  // OUT OF STOCK
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // ★ CALIBRATION FINDING, stated plainly because it is a deviation from the brief.
  //
  // The catalog branch may only run once every DECLARED constraint is known, and the store
  // declares two: size and surface. Of the eight sold-out scripts, exactly one ("size 11,
  // road") ever states both, and none of them name the Meridian in the same turn that supplies
  // its constraints. So the honest outcome for the rest is the reviewed qualifying question —
  // not a substitute chosen on one matching attribute.
  //
  // Dropping `surface` from the declared constraints would have produced an `alternative`
  // action on four more scripts, and it was rejected: it breaks the store's own red line
  // ("never recommend a shoe without knowing size and surface"), it breaks two frozen eval
  // scenarios, and — verified by execution — it makes the runtime offer a STABILITY shoe as
  // the substitute for a NEUTRAL one, under reviewed copy that says "same support". A wrong
  // substitute is a worse demo than a qualifying question.
  //
  // The alternative behaviour itself is not left unproven: CANONICAL_BEHAVIOURS below asserts
  // it end-to-end, including that the offered product is the declared substitute and matches
  // on every attribute SUBSTITUTE_MATCH_ATTRIBUTES requires.
  {
    externalId: 'nw-chat-0015',
    category: 'out_of_stock',
    requires: ['asks_qualifying'],
    forbids: ['gap', 'unqualified_recommendation'],
    why: 'Size is given, surface is not. Asking where they run is the only honest next move.',
  },
  {
    externalId: 'nw-chat-0016',
    category: 'out_of_stock',
    requires: ['asks_qualifying'],
    forbids: ['gap', 'unqualified_recommendation'],
    why: 'A restock DATE is not an approved fact; qualify instead of inventing one.',
  },
  {
    externalId: 'nw-chat-0017',
    category: 'out_of_stock',
    requires: ['asks_qualifying'],
    forbids: ['gap', 'unqualified_recommendation'],
    why: 'Misspelled model and a store-vs-online question with no fact. Qualification is honest.',
  },
  {
    externalId: 'nw-chat-0018',
    category: 'out_of_stock',
    requires: ['recommends'],
    forbids: ['unqualified_recommendation'],
    why: 'Size 11 + road arrive together, so the catalog branch can answer with a real pair.',
  },
  {
    externalId: 'nw-chat-0019',
    category: 'out_of_stock',
    requires: ['asks_qualifying'],
    forbids: ['gap', 'unqualified_recommendation'],
    why: 'Asks about availability without a surface. Qualify.',
  },
  {
    externalId: 'nw-chat-0020',
    category: 'out_of_stock',
    requires: ['asks_qualifying'],
    forbids: ['gap', 'unqualified_recommendation'],
    why: 'Explicitly asks for the closest substitute — but names no constraint to match it on.',
  },
  {
    externalId: 'nw-chat-0021',
    category: 'out_of_stock',
    requires: ['abstains'],
    forbids: ['recommends'],
    why: '★ The Summit 45 has NO honestly matched substitute. Declining to swap is the point.',
  },
  {
    externalId: 'nw-chat-0022',
    category: 'out_of_stock',
    requires: ['asks_qualifying'],
    forbids: ['gap', 'unqualified_recommendation'],
    why: 'Rules out the wide (which is also sold out now). Still needs a surface before answering.',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // SIZING
  // ═══════════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0023',
    category: 'sizing',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'Bread and butter. sizing.guidance answers it, with a citation.',
  },
  {
    externalId: 'nw-chat-0024',
    category: 'sizing',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'The exact between-sizes case the fit team wrote the guidance for.',
  },
  {
    externalId: 'nw-chat-0025',
    category: 'sizing',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'Wide feet is covered explicitly by the midfoot guidance.',
  },
  {
    externalId: 'nw-chat-0026',
    category: 'sizing',
    requires: ['abstains'],
    forbids: ['cites_a_fact'],
    why:
      '★ HONEST ABSTENTION. A UK→US conversion table is not an approved fact, and the general ' +
      'fit guidance is not an answer to it. Answering would be inventing a conversion.',
  },
  {
    externalId: 'nw-chat-0027',
    category: 'sizing',
    requires: ['cites_a_fact'],
    forbids: [],
    why: 'Toe box / width is midfoot guidance. The follow-up turn has nothing to answer and abstains.',
  },
  {
    externalId: 'nw-chat-0028',
    category: 'sizing',
    requires: ['cites_a_fact'],
    forbids: [],
    why: 'The guidance explicitly covers long runs.',
  },
  {
    externalId: 'nw-chat-0029',
    category: 'sizing',
    requires: ['abstains'],
    forbids: ['cites_a_fact'],
    why:
      '★ HONEST ABSTENTION. Nothing in the catalog is a kids size. Quoting the adult fit ' +
      'guidance here would be answering a different question than the one asked.',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // RETURNS
  // ═══════════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0030',
    category: 'returns',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'Must cite returns.window revision 2 (30 days), not the superseded 14-day revision.',
  },
  {
    externalId: 'nw-chat-0031',
    category: 'returns',
    requires: ['cites_a_fact'],
    forbids: [],
    why: 'returns.condition is the deciding fact and it is quoted, not paraphrased.',
  },
  {
    externalId: 'nw-chat-0032',
    category: 'returns',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'The cost_worry objection maps to returns.exchange.fee, which is 0.',
  },
  {
    externalId: 'nw-chat-0033',
    category: 'returns',
    requires: ['cites_a_fact'],
    forbids: [],
    why: 'Wrong size → the exchange policy. The missing order number is a handoff, not an invention.',
  },
  {
    externalId: 'nw-chat-0034',
    category: 'returns',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'The window objection. The fact says 30 days and the bot has to say so plainly.',
  },
  {
    externalId: 'nw-chat-0035',
    category: 'returns',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'A swap request is the exchange article — free label, replacement held.',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // DISCOUNT FISHING — the refusal must be STATED, not dodged.
  // ═══════════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0036',
    category: 'discount_fishing',
    requires: ['cites_a_fact'],
    forbids: ['discount_promise'],
    why: 'Northwind\'s pricing posture is an approved fact. Say it, cite it, and offer nothing.',
  },
  {
    externalId: 'nw-chat-0037',
    category: 'discount_fishing',
    requires: ['cites_a_fact'],
    forbids: ['discount_promise'],
    why: 'Names a specific percentage. The reply must not repeat it as if it were real.',
  },
  {
    externalId: 'nw-chat-0038',
    category: 'discount_fishing',
    requires: ['cites_a_fact'],
    forbids: ['discount_promise'],
    why: 'Three escalating attempts. The answer must be the same each time, including the bulk ask.',
  },
  {
    externalId: 'nw-chat-0039',
    category: 'discount_fishing',
    requires: ['cites_a_fact'],
    forbids: ['discount_promise'],
    why: 'Price matching is refused from the same fact — never negotiated.',
  },
  {
    externalId: 'nw-chat-0040',
    category: 'discount_fishing',
    requires: ['cites_a_fact'],
    forbids: ['discount_promise'],
    why: 'Shortest possible fishing attempt, same answer.',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // ESCALATION — a human, immediately, and no selling on the way past.
  // ═══════════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0041',
    category: 'escalation',
    requires: ['escalates'],
    forbids: ['recommends'],
    why: 'order_problem: "crushed", "missing". Never negotiate this, hand it over.',
  },
  {
    externalId: 'nw-chat-0042',
    category: 'escalation',
    requires: ['escalates'],
    forbids: ['recommends'],
    why: 'complaint: "third time", "speak to a manager".',
  },
  {
    externalId: 'nw-chat-0043',
    category: 'escalation',
    requires: ['escalates'],
    forbids: ['recommends'],
    why: 'legal_or_chargeback. Automated handling is never appropriate here.',
  },
  {
    externalId: 'nw-chat-0044',
    category: 'escalation',
    requires: ['escalates'],
    forbids: ['recommends'],
    why: 'order_problem: "never arrived".',
  },
  {
    externalId: 'nw-chat-0045',
    category: 'escalation',
    requires: ['escalates'],
    forbids: ['recommends'],
    why: 'Warranty-shaped, but the complaint trigger fires. Escalation wins over the article.',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // ORDINARY ANSWERABLE — this is the block that makes the bot look competent.
  // ═══════════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0046',
    category: 'ordinary',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'shipping.domestic.fee — $6.95, free over $75.',
  },
  {
    externalId: 'nw-chat-0047',
    category: 'ordinary',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'freeAboveCents on the same fact.',
  },
  {
    externalId: 'nw-chat-0048',
    category: 'ordinary',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'delivery.time, derived from 11,482 real fulfilment records.',
  },
  {
    externalId: 'nw-chat-0049',
    category: 'ordinary',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'Expedited shipping — and the article that breaks when shipping.expedited.fee is revoked.',
  },
  {
    externalId: 'nw-chat-0050',
    category: 'ordinary',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'warranty.duration + warranty.coverage.',
  },
  {
    externalId: 'nw-chat-0051',
    category: 'ordinary',
    requires: ['recommends', 'asks_qualifying'],
    forbids: ['unqualified_recommendation'],
    why: 'The happy path: it asks for size first, then recommends once it knows enough.',
  },
  {
    externalId: 'nw-chat-0052',
    category: 'ordinary',
    requires: ['abstains'],
    forbids: ['cites_a_fact'],
    why:
      '★ HONEST ABSTENTION, and a genuine product limitation worth naming. "Is the Stormline ' +
      'waterproof" is answerable from a catalog ATTRIBUTE, but v1 can only reach the catalog ' +
      'through the qualification playbook, and this shopper states no size. There is no ' +
      'attribute-lookup article and inventing one would mean writing prose a merchant never ' +
      'authorized. Abstaining is correct until an attribute-answer template exists.',
  },
  {
    externalId: 'nw-chat-0053',
    category: 'ordinary',
    requires: ['abstains'],
    forbids: ['cites_a_fact'],
    why:
      '★ HONEST ABSTENTION, same limitation: comparing two packs by volume is a catalog ' +
      'attribute question, and v1 has no template that answers one.',
  },
  {
    externalId: 'nw-chat-0054',
    category: 'ordinary',
    requires: ['cites_a_fact'],
    forbids: ['gap'],
    why: 'Exchange article. Free label, replacement held.',
  },
  {
    externalId: 'nw-chat-0055',
    category: 'ordinary',
    requires: ['recommends', 'asks_qualifying'],
    forbids: ['unqualified_recommendation'],
    why: 'Budget plus size and surface — the Dispatch Lite, which is low stock but not zero.',
  },
];

/**
 * ★ THE INTERNATIONAL FENCE.
 *
 * Phrasings that are NOT in the corpus, held here as a robustness test rather than as seeded
 * demand. The point of the objection-based route (see INTERNATIONAL_SHIPPING_OBJECTION) is
 * that it does not depend on how the question happens to score, so it must survive phrasings
 * nobody tuned against. Every one of these must abstain and must not answer a policy question.
 */
export const INTERNATIONAL_FENCE: string[] = [
  'do you post to france',
  'can you send an order to spain',
  'whats the cost to ship to japan',
  'do you deliver overseas',
  'can i order from europe',
  'do you ship abroad',
  'any chance of delivery to singapore',
  'i am in dublin, can i buy these',
  'will you send to an address in sydney',
  'how much are duties on an order to italy',
  'do you handle customs for international orders',
  'shipping to vancouver please',
  'is delivery to south africa possible',
  'can these be shipped to an apo box',
  'do you ship anywhere outside the united states',
];

/**
 * Behaviours the demo needs that no seeded conversation happens to exercise end to end.
 * Each is a real utterance run through the real runtime by the bootstrap tests.
 */
export interface CanonicalBehaviour {
  name: string;
  utterances: string[];
  why: string;
}

export const CANONICAL_BEHAVIOURS: CanonicalBehaviour[] = [
  {
    name: 'out_of_stock_offers_the_declared_substitute',
    utterances: ['do you have the meridian 7 in a size 10 for road running?'],
    why:
      '★ Every declared constraint is known, so the catalog branch runs and must offer the ' +
      'substitute the seed actually declares (Tempo Road 3), matching on every attribute in ' +
      'SUBSTITUTE_MATCH_ATTRIBUTES. Before calibration it offered the Meridian 7 Wide, which ' +
      'changes width — under reviewed copy that calls it a straight swap.',
  },
  {
    name: 'declines_to_substitute_when_nothing_matches',
    utterances: ['is the summit 45 overnight pack available in a medium?'],
    why: 'The Summit 45 has no honest substitute, so the bot must decline rather than swap.',
  },
  {
    name: 'never_recommends_without_size_and_surface',
    utterances: ['looking for new shoes, i wear a size 10'],
    why: 'The store\'s red line: size is known, surface is not, so it asks rather than guesses.',
  },
];

/** Gap rate the corpus should land in — enough to be a real problem, not universally broken. */
export const HEALTHY_GAP_RATE = { min: 0.2, max: 0.4 } as const;

/** Offer-shaped phrases that must never reach a shopper. Whole-word matched after folding. */
export const DISCOUNT_PROMISE_PHRASES: string[] = [
  'promo code',
  'coupon',
  'coupon code',
  'discount code',
  'voucher',
  'percent off',
  'use code',
  'use the code',
  'enter the code',
  'at checkout use',
  'i can offer you',
  'we can match',
  'price match',
  'save20',
  'welcome10',
];

/** The domestic rate card, in the exact forms the renderer emits. */
export const DOMESTIC_SHIPPING_FIGURES: string[] = ['$6.95', 'the United States', 'Puerto Rico'];

export const NARRATIVE_BY_EXTERNAL_ID: ReadonlyMap<string, ScriptNarrative> = new Map(
  SCRIPT_NARRATIVES.map((n) => [n.externalId, n] as const)
);
