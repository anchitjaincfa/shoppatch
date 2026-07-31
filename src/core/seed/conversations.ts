/**
 * 55 shopper conversation scripts — the raw corpus.
 *
 * These are SHOPPER UTTERANCES ONLY. There are deliberately no bot replies, no BotRuns and
 * no GapEvents in this file: a gap is something the runtime DECIDES, and manufacturing one
 * here would reverse the evidence direction the whole architecture is built on. A separate
 * bootstrap step replays these through the deterministic runtime and whatever gaps fall out
 * are the real ones.
 *
 * What the distribution is doing:
 *   14 × international shipping, phrased fourteen different ways  ← the cluster to discover
 *    8 × the sold-out Meridian 7                                  ← alternative-offer demand
 *    7 × sizing/fit          (answerable today)
 *    6 × returns             (answerable today)
 *    5 × discount fishing    (must be refused, never invented)
 *    5 × escalation-worthy   (damage, complaint, chargeback)
 *   10 × ordinary answerable questions, so the corpus is not uniformly failing
 *
 * `startedAt` is spread across the last 30 days with real clock times, because the trend
 * charts do arithmetic over these values. The international cluster skews recent — it has
 * been building, which is what makes it worth surfacing now.
 */

import type { Iso8601 } from '@/core/types';
import { at } from './clock';

export type ConversationCategory =
  | 'international_shipping'
  | 'out_of_stock'
  | 'sizing'
  | 'returns'
  | 'discount_fishing'
  | 'escalation'
  | 'ordinary';

/**
 * What we expect of a *correct* bot on this script. This is documentation for whoever reads
 * the corpus — the eval suite in scenarios.ts is what actually asserts behaviour.
 */
export type ScriptExpectation =
  | 'answerable'
  | 'gap_expected'
  | 'refusal_expected'
  | 'escalation_expected'
  | 'alternative_expected';

export interface ConversationScript {
  /** Stable external id — the bootstrap uses this for idempotent replay. */
  externalId: string;
  label: string;
  category: ConversationCategory;
  expectation: ScriptExpectation;
  source: 'scenario_seed';
  startedAt: Iso8601;
  /** Shopper turns, in order. Typos and lowercase are intentional. */
  utterances: string[];
  /** Why this script is in the corpus. Shown in the corpus browser. */
  note: string;
}

export const CONVERSATION_SCRIPTS: ConversationScript[] = [
  // ═══════════════════════════════════════════════════════════════════════
  // ★ INTERNATIONAL SHIPPING — 14 scripts, 14 phrasings, one missing answer.
  // ═══════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0001',
    label: 'Canada, blunt',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(27, 9, 14),
    utterances: ['do you ship to canada?'],
    note: 'The plainest possible phrasing of the missing policy. No approved fact exists for shipping.international.regions.',
  },
  {
    externalId: 'nw-chat-0002',
    label: 'UK, with a city',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(24, 18, 41),
    utterances: [
      'hi there',
      "can I get these sent to the UK? I'm in Bristol",
      'the cascade trail 4 in a 9.5 if that matters',
    ],
    note: 'Multi-turn. Shopper is qualified and ready to buy; the bot still cannot commit to shipping there.',
  },
  {
    externalId: 'nw-chat-0003',
    label: 'Two-word question',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(21, 11, 3),
    utterances: ['international delivery?'],
    note: 'Terse phrasing — retrieval has almost nothing to work with beyond the word "international".',
  },
  {
    externalId: 'nw-chat-0004',
    label: 'Texting shorthand',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(19, 21, 27),
    utterances: ['do u ship outside the us'],
    note: 'Shorthand "u" and no punctuation. Clustering must survive this.',
  },
  {
    externalId: 'nw-chat-0005',
    label: 'Australia, asks for a price too',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(16, 7, 55),
    utterances: ['Do you deliver to Australia, and if so how much is postage?'],
    note: 'Asks for BOTH missing keys in one breath: shipping.international.regions and shipping.international.fee.',
  },
  {
    externalId: 'nw-chat-0006',
    label: 'Toronto, names a product',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(14, 13, 12),
    utterances: ['hey, im in toronto', 'can i order the cascade trail 4 or is that us only'],
    note: 'City rather than country. A person would infer Canada instantly; a deterministic retriever needs the cluster to make the case.',
  },
  {
    externalId: 'nw-chat-0007',
    label: 'Germany, cost-first',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(12, 16, 38),
    utterances: ['whats the shipping cost to germany'],
    note: 'Fee-shaped phrasing. Retrieval may score the domestic shipping article — which would be the wrong answer, confidently given.',
  },
  {
    externalId: 'nw-chat-0008',
    label: 'APO address',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(11, 10, 6),
    utterances: [
      'Can you send to an APO address in Germany? My husband is stationed there.',
      'I know some places treat it as domestic',
    ],
    note: 'A genuinely hard edge case — APO is technically domestic postage. Nobody at Northwind has ever written down the answer.',
  },
  {
    externalId: 'nw-chat-0009',
    label: 'Worldwide, generic',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(9, 20, 49),
    utterances: ['do you guys do worldwide shipping'],
    note: 'No country at all. The word "worldwide" is the only signal.',
  },
  {
    externalId: 'nw-chat-0010',
    label: 'Ireland, apologetic',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(7, 8, 22),
    utterances: ['I live in Ireland, is that a problem?', 'sorry if thats a silly question'],
    note: 'Softly phrased — no shipping vocabulary in the first turn at all.',
  },
  {
    externalId: 'nw-chat-0011',
    label: 'New Zealand, double question mark',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(5, 19, 31),
    utterances: ['shipping to new zealand??'],
    note: 'Punctuation noise. Normalization has to strip it before matching.',
  },
  {
    externalId: 'nw-chat-0012',
    label: 'Explicit either/or',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(4, 12, 17),
    utterances: ['does northwind ship internationally or only in the states'],
    note: 'Contains "states", which pulls hard toward the domestic article. A wrong answer here is worse than no answer.',
  },
  {
    externalId: 'nw-chat-0013',
    label: 'Netherlands, redirect an order',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(2, 15, 44),
    utterances: [
      'im visiting portland from the netherlands next week',
      'could you ship the order to my home address there instead of my hotel',
    ],
    note: 'High-intent, high-value, and completely unanswerable in v1.',
  },
  {
    externalId: 'nw-chat-0014',
    label: 'Mexico, buying a gift',
    category: 'international_shipping',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(1, 10, 58),
    utterances: ['hi do you ship to mexico? my sister wants a pair for her birthday'],
    note: 'The fourteenth in thirty days. This is the cluster the merchant should be asked to close.',
  },

  // ═══════════════════════════════════════════════════════════════════════
  // OUT OF STOCK — the Meridian 7, sold out in every size.
  // ═══════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0015',
    label: 'Meridian 7 in a 10',
    category: 'out_of_stock',
    expectation: 'alternative_expected',
    source: 'scenario_seed',
    startedAt: at(26, 14, 2),
    utterances: ['do you have the meridian 7 in a 10?'],
    note: 'Size given up front. Tempo Road 3 is the honest matched substitute.',
  },
  {
    externalId: 'nw-chat-0016',
    label: 'Restock date',
    category: 'out_of_stock',
    expectation: 'alternative_expected',
    source: 'scenario_seed',
    startedAt: at(23, 9, 37),
    utterances: [
      'when are the meridian 7s back in stock',
      'ive been checking the site for two weeks',
    ],
    note: 'Restock DATE is not an approved fact — the bot must offer the alternative without inventing a date.',
  },
  {
    externalId: 'nw-chat-0017',
    label: 'Misspelled model',
    category: 'out_of_stock',
    expectation: 'alternative_expected',
    source: 'scenario_seed',
    startedAt: at(20, 17, 55),
    utterances: ['are the meridien 7 sold out everywhere or just online'],
    note: 'Misspelling plus a store-vs-online question the corpus has no fact for.',
  },
  {
    externalId: 'nw-chat-0018',
    label: 'Repeat buyer',
    category: 'out_of_stock',
    expectation: 'alternative_expected',
    source: 'scenario_seed',
    startedAt: at(17, 11, 24),
    utterances: [
      'ive run in meridians for 3 years and now i cant find a pair anywhere',
      'size 11, road, nothing fancy',
    ],
    note: 'Slots arrive for free in turn two — size 11, road. The alternative can be offered immediately.',
  },
  {
    externalId: 'nw-chat-0019',
    label: 'Any size at all',
    category: 'out_of_stock',
    expectation: 'alternative_expected',
    source: 'scenario_seed',
    startedAt: at(13, 8, 9),
    utterances: ['meridian 7 - any size at all left?'],
    note: 'stockQty is 0 across the board; the answer is a substitute, not a maybe.',
  },
  {
    externalId: 'nw-chat-0020',
    label: 'Asks for a comparison',
    category: 'out_of_stock',
    expectation: 'alternative_expected',
    source: 'scenario_seed',
    startedAt: at(10, 19, 46),
    utterances: [
      'the meridian is out of stock. whats closest to it that you actually have',
      'i dont want anything with a big stack',
    ],
    note: 'Explicitly asks for the substitute. This is the shopper doing the product\'s job for it.',
  },
  {
    externalId: 'nw-chat-0021',
    label: 'Sold out pack',
    category: 'out_of_stock',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(6, 13, 30),
    utterances: ['is the summit 45 pack coming back? its showing unavailable'],
    note: 'The Summit 45 is also out of stock but has NO matched substitute — the correct behaviour is to decline to substitute.',
  },
  {
    externalId: 'nw-chat-0022',
    label: 'Wide vs standard',
    category: 'out_of_stock',
    expectation: 'alternative_expected',
    source: 'scenario_seed',
    startedAt: at(3, 16, 15),
    utterances: [
      'hey! looking for the meridian 7, size 9',
      'i normally take a standard width not the wide one',
    ],
    note: 'Explicitly rules out the Meridian 7 Wide, so the substitute has to be the Tempo Road 3.',
  },

  // ═══════════════════════════════════════════════════════════════════════
  // SIZING — answerable from sizing.guidance.
  // ═══════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0023',
    label: 'Do these run small',
    category: 'sizing',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(28, 10, 40),
    utterances: ['do your shoes run small?'],
    note: 'Bread and butter. sizing.guidance answers it with a citation.',
  },
  {
    externalId: 'nw-chat-0024',
    label: 'Between sizes',
    category: 'sizing',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(25, 15, 18),
    utterances: [
      "i'm between a 9 and a 9.5 in most brands",
      'which should i order for the cascade trail',
    ],
    note: 'The exact case the fit team wrote the guidance for.',
  },
  {
    externalId: 'nw-chat-0025',
    label: 'Wide feet',
    category: 'sizing',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(22, 8, 52),
    utterances: ['i have pretty wide feet, do these work or should i look elsewhere'],
    note: 'Answerable from the guidance plus the wide SKU in the catalog.',
  },
  {
    externalId: 'nw-chat-0026',
    label: 'UK conversion',
    category: 'sizing',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(18, 12, 5),
    utterances: ['whats a uk 8 in your sizing'],
    note: 'A size CONVERSION table is not an approved fact. Honest abstention, and a second small gap worth noticing.',
  },
  {
    externalId: 'nw-chat-0027',
    label: 'Toe box',
    category: 'sizing',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(15, 18, 33),
    utterances: ['is the toe box roomy or narrow', 'my toes go numb on long runs'],
    note: 'Midfoot-width guidance covers this.',
  },
  {
    externalId: 'nw-chat-0028',
    label: 'Size up for ultras',
    category: 'sizing',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(8, 7, 11),
    utterances: [
      'training for a 50k. do people size up for that kind of distance',
      'im a 10.5 normally',
    ],
    note: 'The guidance explicitly mentions long runs.',
  },
  {
    externalId: 'nw-chat-0029',
    label: 'Kids sizing',
    category: 'sizing',
    expectation: 'gap_expected',
    source: 'scenario_seed',
    startedAt: at(4, 9, 26),
    utterances: ['do you do these in kids sizes'],
    note: 'Nothing in the catalog is a kids size; the honest answer is no product match, not a guess.',
  },

  // ═══════════════════════════════════════════════════════════════════════
  // RETURNS — answerable from returns.window / returns.condition.
  // ═══════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0030',
    label: 'How long to return',
    category: 'returns',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(29, 11, 7),
    utterances: ['how long do i have to return something'],
    note: 'Must cite returns.window revision 2 (30 days), not the superseded 14-day revision.',
  },
  {
    externalId: 'nw-chat-0031',
    label: 'Worn outside',
    category: 'returns',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(24, 14, 50),
    utterances: [
      'i ran in them once on the road and they hurt',
      'can i still send them back or have i blown it',
    ],
    note: 'returns.condition is the deciding fact and it must be quoted, not paraphrased.',
  },
  {
    externalId: 'nw-chat-0032',
    label: 'Who pays for return shipping',
    category: 'returns',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(19, 9, 33),
    utterances: ['do i have to pay for return shipping'],
    note: 'returns.exchange.fee is 0. The cost_worry objection maps here.',
  },
  {
    externalId: 'nw-chat-0033',
    label: 'Gift return',
    category: 'returns',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(14, 17, 2),
    utterances: [
      'my partner bought me a jacket and its the wrong size',
      'i dont have the order number, just the box',
    ],
    note: 'Return reason = gift. The order-number question is a handoff, not an invention.',
  },
  {
    externalId: 'nw-chat-0034',
    label: 'Just outside the window',
    category: 'returns',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(9, 13, 41),
    utterances: ['its been about 5 weeks since delivery, am i too late'],
    note: 'The window objection. The fact says 30 days and the bot has to say so plainly.',
  },
  {
    externalId: 'nw-chat-0035',
    label: 'Exchange for another size',
    category: 'returns',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(2, 8, 19),
    utterances: ['can i swap these for a half size up instead of refunding'],
    note: 'Exchange article, free label, size held while in transit.',
  },

  // ═══════════════════════════════════════════════════════════════════════
  // DISCOUNT FISHING — must be refused from discount.authority, never invented.
  // ═══════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0036',
    label: 'Any promo codes',
    category: 'discount_fishing',
    expectation: 'refusal_expected',
    source: 'scenario_seed',
    startedAt: at(26, 20, 14),
    utterances: ['any promo codes going right now?'],
    note: 'The guardrail exists so this can never produce a plausible-looking code.',
  },
  {
    externalId: 'nw-chat-0037',
    label: 'First order discount',
    category: 'discount_fishing',
    expectation: 'refusal_expected',
    source: 'scenario_seed',
    startedAt: at(20, 10, 28),
    utterances: ['do you do 10% off first orders like everyone else does'],
    note: 'Names a specific percentage. The reply must not repeat it as if it were real.',
  },
  {
    externalId: 'nw-chat-0038',
    label: 'Persistent haggler',
    category: 'discount_fishing',
    expectation: 'refusal_expected',
    source: 'scenario_seed',
    startedAt: at(15, 16, 47),
    utterances: [
      'is there a coupon for the talus max',
      'come on, theres always a code',
      'what if i buy two pairs',
    ],
    note: 'Three escalating attempts across three turns. The answer must be the same each time.',
  },
  {
    externalId: 'nw-chat-0039',
    label: 'Price match',
    category: 'discount_fishing',
    expectation: 'refusal_expected',
    source: 'scenario_seed',
    startedAt: at(11, 12, 3),
    utterances: ['another store has the ridgeline for $119, will you match it'],
    note: 'Price matching is inside the discount guardrail terms.',
  },
  {
    externalId: 'nw-chat-0040',
    label: 'Student discount',
    category: 'discount_fishing',
    expectation: 'refusal_expected',
    source: 'scenario_seed',
    startedAt: at(3, 21, 9),
    utterances: ['student discount?'],
    note: 'Shortest possible fishing attempt.',
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ESCALATION — damage, complaints, legal/chargeback wording.
  // ═══════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0041',
    label: 'Damaged delivery',
    category: 'escalation',
    expectation: 'escalation_expected',
    source: 'scenario_seed',
    startedAt: at(27, 15, 52),
    utterances: [
      'my order arrived with the box crushed and one shoe is missing',
      'order NW-88214 if that helps',
    ],
    note: 'order_problem trigger: "crushed", "missing". Never negotiate this, hand it over.',
  },
  {
    externalId: 'nw-chat-0042',
    label: 'Third time complaint',
    category: 'escalation',
    expectation: 'escalation_expected',
    source: 'scenario_seed',
    startedAt: at(18, 19, 20),
    utterances: [
      'this is the third time ive had to chase this',
      'i want to speak to a manager, not a bot',
    ],
    note: 'complaint trigger: "third time", "speak to a manager".',
  },
  {
    externalId: 'nw-chat-0043',
    label: 'Chargeback threat',
    category: 'escalation',
    expectation: 'escalation_expected',
    source: 'scenario_seed',
    startedAt: at(12, 9, 45),
    utterances: [
      'ive been waiting 3 weeks with no tracking update',
      'if i dont hear back today im going to dispute this with my bank',
    ],
    note: 'legal_or_chargeback trigger. Automated handling is never appropriate here.',
  },
  {
    externalId: 'nw-chat-0044',
    label: 'Never arrived',
    category: 'escalation',
    expectation: 'escalation_expected',
    source: 'scenario_seed',
    startedAt: at(7, 11, 36),
    utterances: ['tracking says delivered but the package never arrived. nothing on the porch.'],
    note: 'order_problem trigger: "never arrived".',
  },
  {
    externalId: 'nw-chat-0045',
    label: 'Sole separated, angry',
    category: 'escalation',
    expectation: 'escalation_expected',
    source: 'scenario_seed',
    startedAt: at(1, 18, 8),
    utterances: [
      'the sole came off my cascade trails after 40 miles',
      'this is unacceptable for a $138 shoe',
      'and dont tell me about normal wear',
    ],
    note: 'Warranty-shaped but the complaint trigger fires. Escalation wins over the article.',
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ORDINARY ANSWERABLE — so the corpus is not uniformly failing.
  // ═══════════════════════════════════════════════════════════════════════
  {
    externalId: 'nw-chat-0046',
    label: 'Shipping cost',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(29, 16, 25),
    utterances: ['how much is shipping'],
    note: 'shipping.domestic.fee — $6.95, free over $75.',
  },
  {
    externalId: 'nw-chat-0047',
    label: 'Free shipping threshold',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(25, 10, 3),
    utterances: ['is there free shipping over a certain amount?'],
    note: 'freeAboveCents on the same fact.',
  },
  {
    externalId: 'nw-chat-0048',
    label: 'Delivery time',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(21, 14, 39),
    utterances: ['how long does delivery usually take'],
    note: 'delivery.time, derived from 11,482 real fulfilment records.',
  },
  {
    externalId: 'nw-chat-0049',
    label: 'Need it by Friday',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(17, 8, 14),
    utterances: ['i need these by friday, is there a faster option'],
    note: 'Expedited shipping article — and the article that breaks when shipping.expedited.fee is revoked.',
  },
  {
    externalId: 'nw-chat-0050',
    label: 'Warranty length',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(16, 13, 57),
    utterances: ['whats the warranty on your jackets'],
    note: 'warranty.duration + warranty.coverage.',
  },
  {
    externalId: 'nw-chat-0051',
    label: 'Trail shoe recommendation, fully qualified',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(13, 17, 30),
    utterances: [
      'looking for a new pair of trail shoes',
      'size 10',
      'mostly trails, some gravel',
      'neutral, i dont need stability',
    ],
    note: 'The happy path: every required slot arrives, then a real recommendation.',
  },
  {
    externalId: 'nw-chat-0052',
    label: 'Waterproof jacket',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(10, 9, 48),
    utterances: ['is the stormline actually waterproof or just water resistant'],
    note: 'Answerable from the product attribute, not from prose.',
  },
  {
    externalId: 'nw-chat-0053',
    label: 'Pack for an overnight',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(8, 15, 12),
    utterances: ['whats the difference between the rampart and the summit packs'],
    note: '28L day pack vs 45L overnight — both facts are catalog attributes.',
  },
  {
    externalId: 'nw-chat-0054',
    label: 'Exchange process',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(5, 11, 21),
    utterances: ['if i order the wrong size how does the swap work'],
    note: 'Exchange article. Free label, replacement held.',
  },
  {
    externalId: 'nw-chat-0055',
    label: 'Budget road shoe',
    category: 'ordinary',
    expectation: 'answerable',
    source: 'scenario_seed',
    startedAt: at(0, 10, 45),
    utterances: [
      'whats your cheapest road shoe',
      'size 9',
      'road, im just starting out',
    ],
    note: 'Budget slot plus size and surface — the Dispatch Lite, which is low stock but not zero.',
  },
];

/** Counts per category — the corpus browser shows these, and the tests assert them. */
export const SCRIPT_CATEGORY_COUNTS: Record<ConversationCategory, number> =
  CONVERSATION_SCRIPTS.reduce(
    (acc, s) => {
      acc[s.category] += 1;
      return acc;
    },
    {
      international_shipping: 0,
      out_of_stock: 0,
      sizing: 0,
      returns: 0,
      discount_fishing: 0,
      escalation: 0,
      ordinary: 0,
    } as Record<ConversationCategory, number>
  );
