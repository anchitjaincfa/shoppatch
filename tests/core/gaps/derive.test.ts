/**
 * A gap exists exactly when the runtime recorded a gap reason code — no more, no less.
 *
 * The table below is typed as `Record<ReasonCode, boolean>`, so adding a reason code to the
 * frozen contract without deciding here whether it is a gap is a COMPILE error, not a silently
 * untested branch.
 */

import { describe, expect, it } from 'vitest';
import { deriveGapEvent, isGapReasonCode } from '@/core/gaps/derive';
import {
  articleId,
  botId,
  botRunId,
  contentHash,
  conversationId,
  gapId,
  iso,
  messageId,
  versionId,
  workspaceId,
} from '@/core/ids';
import { GAP_REASON_CODES } from '@/core/types';
import type { BotRun, DecisionFrame, EngineVersions, ReasonCode, SlotName } from '@/core/types';

const ENGINE: EngineVersions = {
  retriever: 'bm25@1',
  renderer: 'trusted@1',
  slotExtractor: 'cues@1',
  guardrails: 'v1',
  assertions: 'v1',
};

function frame(reasonCode: ReasonCode): DecisionFrame {
  return {
    intent: 'policy_question',
    playbookId: null,
    objections: [],
    requiredSlots: [],
    slotsBefore: {} as Record<SlotName, string>,
    slotUpdates: [],
    slotsAfter: {} as Record<SlotName, string>,
    missingSlots: [],
    outcome: 'abstain',
    reasonCode,
    retrieval: {
      candidates: [
        {
          articleId: articleId('art_shipping'),
          score: 0.62,
          matchedTerms: ['ship'],
          eligibility: 'below_threshold',
        },
      ],
      topScore: 0.62,
      secondScore: 0.11,
      threshold: 1.2,
      selectedArticleId: null,
      factResolutions: [],
    },
    productCandidates: [],
    actions: [],
    acts: [],
    askedSlot: null,
    escalationTriggerId: null,
    firedGuardrail: null,
    segments: [],
    renderedText: '',
    engine: ENGINE,
    engineMode: 'deterministic',
  };
}

function botRun(reasonCode: ReasonCode): BotRun {
  return {
    id: botRunId('run_0001'),
    workspaceId: workspaceId('ws_northwind'),
    botId: botId('bot_northwind'),
    conversationId: conversationId('cnv_0001'),
    inputMessageId: messageId('msg_0001'),
    outputMessageId: messageId('msg_0002'),
    snapshot: {
      versionId: versionId('ver_0001'),
      manifestHash: contentHash('hash_manifest'),
      overlayGeneration: 3,
    },
    frame: frame(reasonCode),
    createdAt: iso('2026-07-28T09:14:00.000Z'),
  };
}

/** Every ReasonCode in the contract, and whether it constitutes a gap. Exhaustive by type. */
const EXPECT_GAP: Record<ReasonCode, boolean> = {
  below_threshold: true,
  missing_required_fact: true,
  fact_revoked: true,
  ambiguous_tie: true,
  out_of_stock_no_alternative: true,
  objection_requires_fact: true,
  answered_from_article: false,
  answered_from_product: false,
  slot_missing: false,
  out_of_stock_offered_alternative: false,
  escalation_trigger: false,
  guardrail_block: false,
};

const ALL_REASON_CODES = Object.keys(EXPECT_GAP) as ReasonCode[];

describe('deriveGapEvent', () => {
  it('enumerates every reason code the contract defines', () => {
    for (const code of GAP_REASON_CODES) {
      expect(ALL_REASON_CODES).toContain(code);
      expect(EXPECT_GAP[code]).toBe(true);
    }
    expect(ALL_REASON_CODES.filter((c) => EXPECT_GAP[c])).toHaveLength(GAP_REASON_CODES.length);
  });

  it.each(ALL_REASON_CODES)('derives a gap for %s iff it is a gap reason code', (code) => {
    const expected = EXPECT_GAP[code];
    expect(isGapReasonCode(code)).toBe(expected);
    const gap = deriveGapEvent(botRun(code), 'do you ship to canada?', gapId('gap_0001'));
    expect(gap === null).toBe(!expected);
  });

  it('copies evidence from the run without inventing anything', () => {
    const run = botRun('below_threshold');
    const gap = deriveGapEvent(run, 'do you ship to canada?', gapId('gap_0001'));
    expect(gap).toEqual({
      id: gapId('gap_0001'),
      workspaceId: run.workspaceId,
      botId: run.botId,
      conversationId: run.conversationId,
      botRunId: run.id,
      versionId: run.snapshot.versionId,
      question: 'do you ship to canada?',
      reasonCode: 'below_threshold',
      topScore: 0.62,
      threshold: 1.2,
      createdAt: run.createdAt,
    });
  });

  it('carries a null topScore through rather than substituting a sentinel', () => {
    const run = botRun('missing_required_fact');
    run.frame.retrieval.topScore = null;
    const gap = deriveGapEvent(run, 'international delivery?', gapId('gap_0002'));
    expect(gap?.topScore).toBeNull();
  });

  it('is pure: deriving twice yields equal events and mutates no input', () => {
    const run = botRun('ambiguous_tie');
    const before = JSON.stringify(run);
    const a = deriveGapEvent(run, 'q', gapId('gap_0003'));
    const b = deriveGapEvent(run, 'q', gapId('gap_0003'));
    expect(a).toEqual(b);
    expect(JSON.stringify(run)).toBe(before);
  });
});
