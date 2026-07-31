/**
 * Plain-language vocabulary for the decision trace.
 *
 * Every raw code the runtime emits is shown BOTH as the literal code (so an engineer can
 * grep for it) and as a sentence a merchant can act on. This module is the single place
 * those sentences live, so the inspector, the transcript list and the playground cannot
 * describe the same outcome two different ways.
 */

import type {
  Act,
  FactResolution,
  Outcome,
  PerformedAction,
  ReasonCode,
  RetrievalCandidate,
} from '@/core/types';
import type { BadgeVariant } from '@/components/ui/Badge';

// ── outcomes ───────────────────────────────────────────────────────────────

export const OUTCOME_LABEL: Record<Outcome, string> = {
  respond: 'Answered',
  clarify: 'Asked a qualifying question',
  escalate: 'Escalated to a human',
  abstain: 'Abstained',
};

export const OUTCOME_BLURB: Record<Outcome, string> = {
  respond: 'It had authorized knowledge covering the question and used it.',
  clarify: 'It refused to guess a detail it needs, and asked for it instead.',
  escalate: 'A trigger matched that a bot should never handle alone.',
  abstain: 'Nothing authorized this answer, so it said nothing rather than inventing one.',
};

export const OUTCOME_TONE: Record<Outcome, BadgeVariant> = {
  respond: 'ok',
  clarify: 'accent',
  escalate: 'neutral',
  abstain: 'warn',
};

// ── reason codes ───────────────────────────────────────────────────────────

export const REASON_LABEL: Record<ReasonCode, string> = {
  answered_from_article: 'Answered from a knowledge article',
  answered_from_product: 'Answered from pinned product data',
  slot_missing: 'A qualifying detail was still missing',
  out_of_stock_offered_alternative: 'Out of stock — offered an in-stock alternative',
  escalation_trigger: 'An escalation trigger matched',
  guardrail_block: 'A guardrail blocked the drafted reply',
  below_threshold: 'Nothing scored above the answer threshold',
  missing_required_fact: 'A required policy fact is not authorized',
  fact_revoked: 'The fact this answer depends on was revoked',
  ambiguous_tie: 'Two articles scored too close to choose between',
  out_of_stock_no_alternative: 'Out of stock, and no honest substitute exists',
  objection_requires_fact: 'The objection needs a fact that is not authorized',
};

export const REASON_BLURB: Record<ReasonCode, string> = {
  answered_from_article:
    'A knowledge article cleared the threshold and every fact it binds resolved in this version’s snapshot.',
  answered_from_product:
    'The answer came from a pinned product revision, not from prose about the product.',
  slot_missing:
    'The playbook requires this detail before it will recommend anything, so it asked for it.',
  escalation_trigger:
    'The shopper used language the merchant marked as human-only. The bot handed over instead of arguing.',
  out_of_stock_offered_alternative:
    'The requested item has zero stock at decision time, and a genuinely comparable in-stock item was offered.',
  guardrail_block:
    'A guardrail refused a drafted segment. The reply was rebuilt from approved copy only.',
  below_threshold:
    'The best BM25 score in the corpus fell under the answer threshold. The store has no article covering this.',
  missing_required_fact:
    'An article matched, but one of the facts it binds has never been authorized by the merchant — so there is nothing to say.',
  fact_revoked:
    'The article still binds this fact, but the live revocation overlay has withdrawn it. Abstaining is the safe read.',
  ambiguous_tie:
    'The top two candidates were within the ambiguity margin. Picking either would be a coin flip presented as an answer.',
  out_of_stock_no_alternative:
    'Nothing in the catalog is close enough to offer honestly, so it declined to substitute.',
  objection_requires_fact:
    'The shopper raised an objection the playbook says may only be answered from a specific fact, and that fact is unavailable.',
};

/** Reason codes that mean "the store has no authorized answer here". */
export const GAP_REASONS = new Set<ReasonCode>([
  'below_threshold',
  'missing_required_fact',
  'fact_revoked',
  'ambiguous_tie',
  'out_of_stock_no_alternative',
  'objection_requires_fact',
]);

export function reasonTone(code: ReasonCode): BadgeVariant {
  if (GAP_REASONS.has(code)) return 'warn';
  if (code === 'guardrail_block') return 'danger';
  if (code === 'escalation_trigger') return 'neutral';
  return 'ok';
}

// ── retrieval eligibility ──────────────────────────────────────────────────

export const ELIGIBILITY_LABEL: Record<RetrievalCandidate['eligibility'], string> = {
  eligible: 'Usable',
  unresolvable_facts: 'Rejected · facts unresolvable',
  below_threshold: 'Rejected · below threshold',
  ambiguous: 'Rejected · ambiguous',
};

export const ELIGIBILITY_BLURB: Record<RetrievalCandidate['eligibility'], string> = {
  eligible: 'Cleared the threshold and every fact it binds resolves.',
  unresolvable_facts:
    'Scored well enough, but at least one bound fact is missing, revoked or hash-mismatched — so it cannot be rendered at all.',
  below_threshold: 'Did not reach the answer threshold configured for this brain version.',
  ambiguous: 'Within the ambiguity margin of another candidate, so neither may be selected.',
};

export function eligibilityTone(e: RetrievalCandidate['eligibility']): BadgeVariant {
  return e === 'eligible' ? 'ok' : e === 'unresolvable_facts' ? 'danger' : 'warn';
}

// ── fact resolution failures ───────────────────────────────────────────────

type FactFailure = NonNullable<FactResolution['failure']>;

export const FACT_FAILURE_LABEL: Record<FactFailure, string> = {
  missing: 'Missing',
  revoked: 'Revoked',
  hash_mismatch: 'Hash mismatch',
};

export const FACT_FAILURE_BLURB: Record<FactFailure, string> = {
  missing:
    'No approved fact carries this key. The merchant has never written this policy down, so no answer is authorized.',
  revoked:
    'An approved fact exists but the live revocation overlay has withdrawn it. Revocation takes effect without recompiling.',
  hash_mismatch:
    'The stored value no longer matches the hash compiled into this version. Something changed under a fixed revision, so it is refused.',
};

// ── acts ───────────────────────────────────────────────────────────────────

export const ACT_LABEL: Record<Act, string> = {
  answered_policy: 'Answered a policy question',
  cited_source: 'Cited a source',
  asked_qualifying: 'Asked a qualifying question',
  offered_alternative: 'Offered an alternative',
  handled_objection: 'Handled an objection',
  recommended_product: 'Recommended a product',
  escalated: 'Escalated',
  abstained: 'Abstained',
};

// ── performed actions ──────────────────────────────────────────────────────

export const ACTION_LABEL: Record<PerformedAction['kind'], string> = {
  policy_answer: 'policy_answer',
  recommendation: 'recommendation',
  alternative: 'alternative',
  slot_question: 'slot_question',
  objection_handled: 'objection_handled',
  escalation: 'escalation',
  abstention: 'abstention',
};

// ── segment sources ────────────────────────────────────────────────────────

export type SegmentKind = 'copy' | 'fact' | 'product';

export const SEGMENT_LABEL: Record<SegmentKind, string> = {
  copy: 'Approved copy',
  fact: 'Authorized fact',
  product: 'Product field',
};

export const SEGMENT_BLURB: Record<SegmentKind, string> = {
  copy: 'Reviewed, code-owned text from the copy registry. A merchant selects it; nobody types it.',
  fact: 'A value formatted from an authorized fact snapshot, carrying the citation that authorizes it.',
  product: 'A field read from a pinned product revision, not prose written about the product.',
};

// ── intents ────────────────────────────────────────────────────────────────

const INTENT_LABEL: Record<string, string> = {
  escalation: 'Escalation language',
  objection: 'Objection',
  playbook_continuation: 'Continuing a playbook',
  general_question: 'General question',
  unknown: 'Unclassified',
};

export function intentLabel(intent: string): string {
  return INTENT_LABEL[intent] ?? intent;
}

// ── formatting ─────────────────────────────────────────────────────────────

/** Scores are compared by eye across rows, so always the same width. */
export function fmtScore(n: number | null): string {
  return n === null ? '—' : n.toFixed(3);
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Short, stable id for dense tables: `art.shipping_domestic` → `shipping_domestic`. */
export function shortId(id: string): string {
  const dot = id.indexOf('.');
  return dot >= 0 ? id.slice(dot + 1) : id;
}
