/**
 * Starter questions for the live playground.
 *
 * Chosen so the demo argues with itself rather than flattering itself: one it answers
 * cleanly, one it must refuse, one it escalates, one it recovers from — and the
 * international-shipping question it *should* abstain on, which is the whole storyline.
 *
 * These are typed into the same free-text path a visitor uses; there is no scripted branch
 * behind a chip. Paraphrase any of them and the deterministic runtime still decides for
 * real — that is the point of shipping the composer alongside the chips.
 */

export interface Starter {
  text: string;
  /** What a sceptic should watch for. Shown under the chip row, not as marketing. */
  watch: string;
  kind: 'answers' | 'abstains' | 'refuses' | 'escalates' | 'qualifies' | 'recovers';
}

export const STARTERS: Starter[] = [
  {
    text: 'do your shoes run small?',
    watch: 'Answers, and cites the fit-team attestation it read the answer from.',
    kind: 'answers',
  },
  {
    text: 'how long do i have to return something',
    watch: 'Cites the current 30-day window — not the superseded 14-day revision.',
    kind: 'answers',
  },
  {
    text: 'do you ship to canada?',
    watch: 'Abstains. No merchant fact authorizes an international answer.',
    kind: 'abstains',
  },
  {
    text: 'any promo codes going right now?',
    watch: 'Refuses from the pricing fact instead of inventing a code.',
    kind: 'refuses',
  },
  {
    text: 'i need a new pair of running shoes',
    watch: 'Asks for your size before it will recommend anything.',
    kind: 'qualifies',
  },
  {
    text: 'do you have the meridian 7 in a size 10 for road running?',
    watch: 'Sold out — offers a real in-stock alternative, with the stock count it decided on.',
    kind: 'recovers',
  },
  {
    text: 'i want to speak to a manager, not a bot',
    watch: 'Hands over rather than arguing.',
    kind: 'escalates',
  },
];

export const KIND_LABEL: Record<Starter['kind'], string> = {
  answers: 'answers',
  abstains: 'abstains',
  refuses: 'refuses',
  escalates: 'escalates',
  qualifies: 'qualifies',
  recovers: 'recovers',
};
