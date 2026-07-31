/**
 * The copy contract between the runtime and whatever compiled the BrainManifest.
 *
 * Abstaining is a first-class outcome, so the abstention message is a first-class piece of
 * APPROVED COPY — not a string literal in the decision policy. Same for the escalation
 * hand-off and the connective tissue around a product recommendation.
 *
 * The runtime therefore needs to find a handful of copy blocks by ROLE. It does that in three
 * deterministic steps:
 *
 *   1. an explicit override supplied by the caller (`RuntimeOptions.copy`) — the exact,
 *      non-guessing way for a compiler to wire its own ids;
 *   2. a table of known naming conventions for that role;
 *   3. a cascade to the generic fallback, then to any registry entry the manifest itself
 *      labels a fallback/abstention, chosen by lexicographic id.
 *
 * If none of that finds approved copy, the runtime throws. It will never substitute a code
 * literal, and it will never repurpose an unrelated approved sentence as an apology.
 */

import type { ApprovedCopy, CopyId, GapReasonCode } from '@/core/types';
import { copyId } from '@/core/ids';
import { RuntimeManifestError } from './errors';
import { compareIds } from './retrieval';

export type CopyRole =
  | 'fallback.generic'
  | 'fallback.below_threshold'
  | 'fallback.missing_required_fact'
  | 'fallback.fact_revoked'
  | 'fallback.ambiguous_tie'
  | 'fallback.out_of_stock_no_alternative'
  | 'fallback.objection_requires_fact'
  | 'fallback.guardrail_block'
  | 'escalation'
  | 'objection.intro'
  | 'product.recommendation_intro'
  | 'product.alternative_intro'
  | 'product.price_prefix'
  | 'product.stock_prefix'
  | 'product.sentence_end';

export type CopyOverrides = Partial<Record<CopyRole, CopyId>>;

/**
 * Accepted ids per role, most specific first. The `copy.*` family is this runtime's own
 * convention; the `cp.*` family matches the shipped seed corpus. A compiler that uses neither
 * passes `RuntimeOptions.copy` instead of hoping a heuristic guesses right.
 */
export const COPY_ROLE_CANDIDATES: Readonly<Record<CopyRole, readonly CopyId[]>> = {
  'fallback.generic': [copyId('copy.fallback.generic'), copyId('cp.abstain.general')],
  'fallback.below_threshold': [
    copyId('copy.fallback.below_threshold'),
    copyId('cp.abstain.general'),
  ],
  'fallback.missing_required_fact': [
    copyId('copy.fallback.missing_required_fact'),
    copyId('cp.abstain.policy_gap'),
  ],
  'fallback.fact_revoked': [copyId('copy.fallback.fact_revoked'), copyId('cp.abstain.policy_gap')],
  'fallback.ambiguous_tie': [copyId('copy.fallback.ambiguous_tie'), copyId('cp.abstain.general')],
  'fallback.out_of_stock_no_alternative': [
    copyId('copy.fallback.out_of_stock_no_alternative'),
    copyId('cp.abstain.no_alternative'),
  ],
  'fallback.objection_requires_fact': [
    copyId('copy.fallback.objection_requires_fact'),
    copyId('cp.abstain.policy_gap'),
  ],
  'fallback.guardrail_block': [
    copyId('copy.fallback.guardrail_block'),
    copyId('cp.abstain.handoff'),
    copyId('cp.abstain.policy_gap'),
  ],
  escalation: [
    copyId('copy.escalation.handoff'),
    copyId('cp.escalate.followup'),
    copyId('cp.abstain.handoff'),
  ],
  'objection.intro': [copyId('copy.objection.intro'), copyId('cp.ack.good_question')],
  'product.recommendation_intro': [copyId('copy.product.recommendation_intro'), copyId('cp.reco.intro')],
  'product.alternative_intro': [copyId('copy.product.alternative_intro'), copyId('cp.oos.alt_intro')],
  'product.price_prefix': [
    copyId('copy.product.price_prefix'),
    copyId('cp.reco.price_connective'),
    copyId('cp.oos.alt_price_connective'),
  ],
  'product.stock_prefix': [copyId('copy.product.stock_prefix')],
  'product.sentence_end': [copyId('copy.product.sentence_end'), copyId('cp.reco.outro')],
};

/** One reviewed abstention message per honest reason the bot can decline to answer. */
export const FALLBACK_ROLE_BY_REASON: Readonly<Record<GapReasonCode, CopyRole>> = {
  below_threshold: 'fallback.below_threshold',
  missing_required_fact: 'fallback.missing_required_fact',
  fact_revoked: 'fallback.fact_revoked',
  ambiguous_tie: 'fallback.ambiguous_tie',
  out_of_stock_no_alternative: 'fallback.out_of_stock_no_alternative',
  objection_requires_fact: 'fallback.objection_requires_fact',
};

/** Every id the runtime may look for. Exported so a seed validator can assert coverage. */
export const REQUIRED_COPY_IDS: readonly CopyId[] = Object.values(COPY_ROLE_CANDIDATES).flat();

function lookup(
  index: ReadonlyMap<CopyId, ApprovedCopy>,
  ids: readonly CopyId[]
): ApprovedCopy | null {
  for (const id of ids) {
    const hit = index.get(id);
    if (hit) return hit;
  }
  return null;
}

/** Optional connective copy: absent simply means that connective is omitted. */
export function optionalCopyForRole(
  index: ReadonlyMap<CopyId, ApprovedCopy>,
  role: CopyRole,
  overrides: CopyOverrides = {}
): ApprovedCopy | null {
  const explicit = overrides[role];
  return lookup(index, explicit ? [explicit, ...COPY_ROLE_CANDIDATES[role]] : COPY_ROLE_CANDIDATES[role]);
}

/** Required copy: falls back through the generic apology, then throws rather than invent one. */
export function copyForRole(
  index: ReadonlyMap<CopyId, ApprovedCopy>,
  role: CopyRole,
  overrides: CopyOverrides = {}
): ApprovedCopy {
  const direct = optionalCopyForRole(index, role, overrides);
  if (direct) return direct;

  const generic = optionalCopyForRole(index, 'fallback.generic', overrides);
  if (generic) return generic;

  // Last resort: an entry the registry itself labels a fallback/abstention, chosen
  // deterministically. Deliberately NOT "any copy at all" — emitting an unrelated approved
  // sentence as an abstention would be misleading, which is the one thing this runtime may
  // never be.
  const labelled = [...index.values()]
    .filter((c) => /fallback|abstain/.test(String(c.id)))
    .sort((a, b) => compareIds(a.id, b.id))[0];
  if (labelled) return labelled;

  throw new RuntimeManifestError(
    `no approved copy for role '${role}' and no fallback copy in the manifest`
  );
}

export function fallbackCopyFor(
  index: ReadonlyMap<CopyId, ApprovedCopy>,
  reason: GapReasonCode,
  overrides: CopyOverrides = {}
): ApprovedCopy {
  return copyForRole(index, FALLBACK_ROLE_BY_REASON[reason], overrides);
}
