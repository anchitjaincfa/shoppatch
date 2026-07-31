/**
 * Literal GapEvent fixtures for the gap engine.
 *
 * Deliberately hand-written rather than imported from src/core/seed or produced by the runtime:
 * these tests must fail when the CLUSTERING changes, not when someone rewords the seed corpus or
 * retunes the retriever. The only production code the tests share with the engine is the one
 * tokenizer, which is the point of there being only one.
 */

import {
  botId,
  botRunId,
  conversationId,
  gapId,
  iso,
  versionId,
  workspaceId,
} from '@/core/ids';
import type { GapEvent, GapReasonCode } from '@/core/types';

export const WS = workspaceId('ws_northwind');
export const BOT = botId('bot_northwind');
export const VERSION = versionId('ver_0001');

/** `at(3, 14, 5)` → 3 days before 2026-07-30T00:00:00Z, 14:05 UTC. Pure arithmetic. */
const DAY0_MS = Date.UTC(2026, 6, 30, 0, 0, 0, 0);
export function at(daysAgo: number, hour = 12, minute = 0) {
  return iso(
    new Date(DAY0_MS - daysAgo * 86_400_000 + hour * 3_600_000 + minute * 60_000).toISOString()
  );
}

/**
 * The default timestamp is a pure function of the id — never a counter, because a counter would
 * make a fixture's timestamp depend on how many other fixtures were built first.
 */
function defaultCreatedAt(id: string) {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return at(1 + (sum % 28), 9, 0);
}

export function makeGap(input: {
  id: string;
  question: string;
  reasonCode?: GapReasonCode;
  createdAt?: ReturnType<typeof iso>;
  topScore?: number | null;
}): GapEvent {
  return {
    id: gapId(input.id),
    workspaceId: WS,
    botId: BOT,
    conversationId: conversationId(`cnv_${input.id}`),
    botRunId: botRunId(`run_${input.id}`),
    versionId: VERSION,
    question: input.question,
    reasonCode: input.reasonCode ?? 'below_threshold',
    topScore: input.topScore === undefined ? 0.41 : input.topScore,
    threshold: 1.2,
    createdAt: input.createdAt ?? defaultCreatedAt(input.id),
  };
}

/**
 * ★ The fourteen phrasings of ONE unanswered question. Fourteen shoppers, thirty days, no two
 * of them phrased alike — several share no vocabulary at all ("do you ship to canada?" vs
 * "I live in Ireland, is that a problem?"). Landing these in one cluster is the whole job.
 */
export const INTERNATIONAL_QUESTIONS: readonly string[] = [
  'do you ship to canada?',
  "can I get these sent to the UK? I'm in Bristol",
  'international delivery?',
  'do u ship outside the us',
  'Do you deliver to Australia, and if so how much is postage?',
  'can i order the cascade trail 4 or is that us only',
  'whats the shipping cost to germany',
  'Can you send to an APO address in Germany? My husband is stationed there.',
  'do you guys do worldwide shipping',
  'I live in Ireland, is that a problem?',
  'shipping to new zealand??',
  'does northwind ship internationally or only in the states',
  'im visiting portland from the netherlands next week',
  'hi do you ship to mexico? my sister wants a pair for her birthday',
];

/** Days-ago of each international gap — the pattern skews recent, exactly as the brief describes. */
const INTERNATIONAL_DAYS = [27, 24, 21, 19, 16, 14, 12, 11, 9, 7, 5, 4, 2, 1];

export const INTERNATIONAL_GAPS: GapEvent[] = INTERNATIONAL_QUESTIONS.map((question, i) =>
  makeGap({
    id: `gap_intl_${String(i + 1).padStart(2, '0')}`,
    question,
    reasonCode: i % 3 === 0 ? 'missing_required_fact' : 'below_threshold',
    createdAt: at(INTERNATIONAL_DAYS[i], 9 + (i % 8), (i * 7) % 60),
  })
);

/** A sizing question. It must NOT join the international cluster. */
export const SIZING_GAP = makeGap({
  id: 'gap_size_01',
  question: 'do these run big or should i size down a half size',
  reasonCode: 'below_threshold',
  createdAt: at(20, 10, 30),
});

export const SIZING_GAPS: GapEvent[] = [
  SIZING_GAP,
  makeGap({
    id: 'gap_size_02',
    question: 'are these true to size for wide feet',
    reasonCode: 'below_threshold',
    createdAt: at(13, 11, 15),
  }),
];

export const OTHER_TOPIC_GAPS: GapEvent[] = [
  makeGap({
    id: 'gap_stock_01',
    question: 'is the meridian 7 back in stock in a 10',
    reasonCode: 'out_of_stock_no_alternative',
    createdAt: at(26, 14, 2),
  }),
  makeGap({
    id: 'gap_stock_02',
    question: 'the meridian 7 is sold out everywhere, when do you restock',
    reasonCode: 'out_of_stock_no_alternative',
    createdAt: at(18, 16, 40),
  }),
  makeGap({
    id: 'gap_warranty_01',
    question: 'the sole came apart after two months, is that covered by the warranty',
    reasonCode: 'missing_required_fact',
    createdAt: at(15, 8, 5),
  }),
  makeGap({
    id: 'gap_discount_01',
    question: 'any chance of a student discount or a promo code',
    reasonCode: 'objection_requires_fact',
    createdAt: at(10, 19, 20),
  }),
  // ── near misses: these share shipping vocabulary with the international cluster and must
  //    still stay out of it. Domestic shipping is a DIFFERENT question with a different answer.
  makeGap({
    id: 'gap_domestic_01',
    question: 'how much is shipping to oregon',
    reasonCode: 'below_threshold',
    createdAt: at(22, 12, 45),
  }),
  makeGap({
    id: 'gap_domestic_02',
    question: 'how long does shipping take to arrive',
    reasonCode: 'below_threshold',
    createdAt: at(6, 15, 10),
  }),
];

/** The full corpus used by most tests. */
export const CORPUS: GapEvent[] = [...INTERNATIONAL_GAPS, ...SIZING_GAPS, ...OTHER_TOPIC_GAPS];

export const INTERNATIONAL_GAP_IDS = INTERNATIONAL_GAPS.map((g) => g.id);

/**
 * Deterministic shuffles. A seeded LCG, not Math.random: a flaky determinism test is worse than
 * no determinism test, and these permutations must be identical on every machine.
 */
export function shuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let state = seed >>> 0 || 1;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** Deterministic id factory shaped like core/ids' IdFactory, without importing the store. */
export function testIds(prefixSeed = 0) {
  let n = prefixSeed;
  return {
    next(prefix: string) {
      n += 1;
      return `${prefix}_${String(n).padStart(4, '0')}`;
    },
  };
}

export const FIXED_CLOCK = () => Date.UTC(2026, 6, 30, 17, 0, 0, 0);
