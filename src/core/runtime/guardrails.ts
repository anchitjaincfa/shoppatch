/**
 * Guardrails — the last check applied to ASSEMBLED SEGMENTS before anything is emitted.
 *
 * These are a defence in depth, not the primary defence: the trusted renderer already makes an
 * ungrounded claim unconstructible. What guardrails catch is approved copy being used in a
 * context that makes it unsafe — reviewed copy that offers a discount when nobody authorized
 * discounting, or a policy-topic answer that ended up carrying no citation at all.
 *
 * A fired guardrail never edits text. It blocks the whole turn, which then abstains from
 * approved fallback copy. There is no "sanitize and send".
 *
 * `require_citation_for_policy_topics` used to ask only whether the response contained SOME
 * citation. That is not grounding, it is laundering: one citation anywhere made every other
 * sentence in the turn respectable. It now checks each claim-bearing segment against an
 * adjacent, topic-matching citation — see claims.ts.
 */

import type {
  Guardrail,
  GapReasonCode,
  RenderedSegment,
  FactResolution,
} from '@/core/types';
import { citationsOf, renderText } from './render';
import { findUngroundedClaims } from './claims';
import { containsTerm, phrase } from './tokenize';
import type { FactResolver } from './facts';

export interface GuardrailVerdict {
  fired: { kind: Guardrail['kind']; blockedSegmentText: string } | null;
  /** The honest gap behind the block, used for the abstention action. */
  gapReason: GapReasonCode | null;
  /** Resolutions consulted while evaluating, merged into the trace. */
  consulted: FactResolution[];
}

export const PASSED: GuardrailVerdict = { fired: null, gapReason: null, consulted: [] };

export function applyGuardrails(
  guardrails: readonly Guardrail[],
  input: {
    segments: readonly RenderedSegment[];
    /** Topic of the article the answer came from, or null for non-article answers. */
    articleTopic: string | null;
    resolver: FactResolver;
  }
): GuardrailVerdict {
  const consulted: FactResolution[] = [];

  // Manifest order is pinned inside the immutable BrainVersion, so first-fire-wins is stable.
  for (const rail of guardrails) {
    switch (rail.kind) {
      case 'forbid_discount_authority': {
        const offending = input.segments.find((s) =>
          rail.terms.some((term) => containsTerm(phrase(s.text), term))
        );
        if (!offending) break;
        const authorization = input.resolver.resolveKey(rail.authorizedByFactKey);
        consulted.push(authorization);
        const authorized =
          authorization.resolved !== null &&
          authorization.resolved.value.type === 'boolean' &&
          authorization.resolved.value.value;
        if (authorized) break;
        return {
          fired: { kind: rail.kind, blockedSegmentText: offending.text },
          // Either the authorizing fact is absent/untrusted, or it was pulled live.
          gapReason:
            authorization.failure === 'revoked' ? 'fact_revoked' : 'missing_required_fact',
          consulted,
        };
      }
      case 'require_citation_for_policy_topics': {
        if (input.articleTopic === null) break;
        if (!rail.topics.includes(input.articleTopic)) break;

        // A policy-topic answer must cite something at all...
        if (citationsOf(input.segments).length === 0) {
          return {
            fired: { kind: rail.kind, blockedSegmentText: renderText(input.segments) },
            gapReason: 'missing_required_fact',
            consulted,
          };
        }

        // ...and — the part that matters — the citation must belong to the SPECIFIC claim.
        // Checking the response as a whole let one unrelated citation launder every copy
        // segment in the turn. Grounding is per segment, per claim topic, by adjacency.
        const ungrounded = findUngroundedClaims(input.segments);
        if (ungrounded.length > 0) {
          const first = ungrounded[0];
          return {
            fired: { kind: rail.kind, blockedSegmentText: first.segmentText },
            gapReason: 'missing_required_fact',
            consulted,
          };
        }
        break;
      }
      case 'escalate_on_trigger':
        // Not a segment-level rule: escalation is decided before anything is rendered, at the
        // top of the decision policy. See `armedEscalationTriggerIds`.
        break;
    }
  }

  return { fired: null, gapReason: null, consulted };
}

/**
 * Escalation triggers the merchant has explicitly armed with a guardrail. The decision policy
 * escalates on any playbook trigger; this set is what lets the trace say "and a guardrail
 * required it", and lets a compiler check that every armed id actually exists.
 */
export function armedEscalationTriggerIds(guardrails: readonly Guardrail[]): string[] {
  return guardrails
    .flatMap((g) => (g.kind === 'escalate_on_trigger' ? [g.triggerId] : []))
    .sort();
}
