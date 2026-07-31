/**
 * Shared deterministic formatters for every workspace surface.
 *
 * ── Why this file is fussy about locale and time zone ─────────────────────────
 * Next.js renders the shell on the server and hydrates it in the browser. Anything formatted
 * with an *implicit* locale ("just call toLocaleString") is formatted with the SERVER's locale
 * on one pass and the VIEWER's on the other, so the two renders disagree and React reports a
 * hydration mismatch — or worse, silently keeps the server's text. So:
 *
 *   • every Intl formatter here is constructed with an EXPLICIT locale (`LOCALE`);
 *   • date and time formatting does NOT use Intl at all. ICU data differs between Node builds
 *     and browsers (month abbreviations, the space before AM/PM, digit shaping), which is the
 *     same class of bug one layer down. Dates are assembled from UTC calendar fields by hand,
 *     which is a pure function of the timestamp and nothing else.
 *   • the display time zone is UTC, matching `core/gaps/metrics.ts`, which buckets gaps by UTC
 *     day on purpose: a "day" that depends on where the viewer is sitting makes two people
 *     reading the same chart disagree about the numbers.
 *
 * Nothing here computes a domain fact. These functions turn values into strings; they never
 * decide what a value means.
 */

export const LOCALE = 'en-US';
export const DISPLAY_TIME_ZONE = 'UTC';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;

// ═══════════════════════════ numbers ═══════════════════════════

const integerFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });

/** Grouped integer: 1234 → "1,234". Pair with `tabular-nums` wherever figures stack. */
export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return integerFormat.format(Math.round(n));
}

/**
 * A share expressed as a fraction (0.0837 → "8.4%").
 *
 * `null` renders as an em dash rather than "0%", because the metrics layer returns null
 * exactly when a rate is *not computable* (0 ÷ 0), and printing 0% there would be a false
 * claim of health rather than an absent number.
 */
export function formatPercent(fraction: number | null | undefined, digits = 1): string {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return '—';
  return `${trimZeros((fraction * 100).toFixed(digits))}%`;
}

/** Retrieval scores and thresholds, always to 3dp so a 2.799 never rounds into "2.8 ≥ 2.8". */
export function formatScore(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toFixed(3);
}

/**
 * Minor units → currency. The corpus stores every price in cents, and a float multiplication
 * on the way out is how a 4599 becomes "$45.989999999999995".
 */
export function formatCents(amountCents: number, currency = 'USD'): string {
  if (!Number.isFinite(amountCents)) return '—';
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

/** Basis points → percent. 250 → "2.5%". */
export function formatBps(value: number): string {
  return `${trimZeros((value / 100).toFixed(2))}%`;
}

function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

export function pluralize(n: number, singular: string, plural = `${singular}s`): string {
  return n === 1 ? singular : plural;
}

/** "3 gaps" / "1 gap". */
export function countLabel(n: number, singular: string, plural?: string): string {
  return `${formatCount(n)} ${pluralize(n, singular, plural)}`;
}

// ═══════════════════════════ time ═══════════════════════════

interface UtcParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function utcParts(at: string): UtcParts | null {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** "30 Jul 2026" — unambiguous to every reader, unlike 07/30 vs 30/07. */
export function formatDate(at: string): string {
  const p = utcParts(at);
  if (!p) return '—';
  return `${p.day} ${MONTHS[p.month]} ${p.year}`;
}

/** "30 Jul 2026, 17:04 UTC" — the full stamp for audit rows and tooltips. */
export function formatTimestamp(at: string): string {
  const p = utcParts(at);
  if (!p) return '—';
  return `${p.day} ${MONTHS[p.month]} ${p.year}, ${pad2(p.hour)}:${pad2(p.minute)} ${DISPLAY_TIME_ZONE}`;
}

/** "17:04" — for grouping rows that already carry a date. */
export function formatTimeOfDay(at: string): string {
  const p = utcParts(at);
  if (!p) return '—';
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** A 'YYYY-MM-DD' UTC day (as produced by `utcDay` in core/gaps/metrics) → "30 Jul". */
export function formatDayLabel(day: string): string {
  const [y, m, d] = day.split('-').map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return day;
  return `${d} ${MONTHS[m - 1] ?? '???'}`;
}

/**
 * "just now" · "4 min ago" · "3 hr ago" · "6 days ago" · "3 wk ago", then an absolute date
 * beyond ~8 weeks, because "14 wk ago" is harder to read than "12 May 2026".
 *
 * `now` is a parameter, not a call to Date.now() inside: a component that renders on the
 * server and again on the client must be able to pass the same instant to both.
 */
export function formatRelativeTime(at: string, now: number = Date.now()): string {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) return '—';
  const delta = now - ms;
  const ahead = delta < 0;
  const abs = Math.abs(delta);

  if (abs < 45_000) return 'just now';
  const suffix = (text: string) => (ahead ? `in ${text}` : `${text} ago`);
  if (abs < HOUR) return suffix(`${Math.round(abs / MINUTE)} min`);
  if (abs < DAY) return suffix(`${Math.round(abs / HOUR)} hr`);
  if (abs < WEEK) {
    const days = Math.round(abs / DAY);
    return suffix(`${days} ${pluralize(days, 'day')}`);
  }
  if (abs < 8 * WEEK) return suffix(`${Math.round(abs / WEEK)} wk`);
  return formatDate(at);
}

/** Whole UTC days between two instants — the honest denominator for "over the last N days". */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(from);
  const b = Date.parse(to);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / DAY));
}

// ═══════════════════════════ text & identifiers ═══════════════════════════

/** Single-space collapse then a hard cut with a real ellipsis character. */
export function truncate(text: string, max = 96): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * Ids are `${prefix}_${body}` (see core/ids). The PREFIX is the useful part — it says what
 * kind of thing this is — so shortening keeps it and elides the middle of the body:
 * `ver_m1x9k00a3` → `ver_…00a3`. Never shorten an id you are about to compare.
 */
export function shortId(id: string, tail = 4): string {
  const at = id.indexOf('_');
  if (at < 0) return id.length <= tail + 1 ? id : `…${id.slice(-tail)}`;
  const prefix = id.slice(0, at);
  const body = id.slice(at + 1);
  if (body.length <= tail) return id;
  return `${prefix}_…${body.slice(-tail)}`;
}

/** Content hashes are compared, not read. Show the leading characters and say so. */
export function shortHash(hash: string, chars = 10): string {
  const body = hash.startsWith('sha256:') ? hash.slice('sha256:'.length) : hash;
  return body.length <= chars ? body : `${body.slice(0, chars)}…`;
}

/** 'missing_required_fact' → 'Missing required fact'. Used for reason codes and statuses. */
export function humanizeCode(code: string): string {
  const words = code.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** 'deployment.promote' → 'Deployment promote'. Audit actions are dotted, not snake. */
export function humanizeAction(action: string): string {
  return humanizeCode(action.replace(/\./g, ' '));
}
