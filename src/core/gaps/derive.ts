/**
 * A gap is a RECORDED FAILURE, not an inference.
 *
 * `deriveGapEvent` does not read a transcript and decide something looks unanswered. It reads
 * the reason code the runtime already committed to in its DecisionFrame. If the bot abstained
 * because retrieval fell below its pinned threshold, or a required fact was missing/revoked,
 * or two articles tied, or nothing was in stock — that is a gap, and nothing else is.
 *
 * The store performs the same derivation inline while planning a chat turn (it has to: the
 * GapEvent is written in the same transaction as the BotRun). This module is the single
 * canonical definition of the PREDICATE that decision rests on, so the two can never drift.
 *
 * Pure: no clock, no ids, no randomness. Everything time-like or identity-like is passed in.
 */

import { GAP_REASON_CODES } from '@/core/types';
import type { BotRun, GapEvent, GapId, GapReasonCode, ReasonCode } from '@/core/types';

/**
 * THE canonical predicate. A ReasonCode is a gap reason code iff it is a member of the frozen
 * GAP_REASON_CODES tuple in core/types — never because it "sounds like" a failure.
 */
export function isGapReasonCode(code: ReasonCode): code is GapReasonCode {
  return (GAP_REASON_CODES as readonly string[]).includes(code);
}

/**
 * Returns a GapEvent IF AND ONLY IF the run's frame carries a gap reason code.
 *
 * `question` is the shopper text of the turn that produced this run. It is carried as
 * EVIDENCE OF DEMAND — quoted back to a merchant so they can see what was asked. It is never
 * a source of an answer: there is no path from this string to a FactValue anywhere.
 *
 * @param botRun  the run whose frame is being inspected
 * @param question the shopper utterance for that run (BotRun stores the message id, not text)
 * @param id      caller-allocated GapId (ids come from an injected factory, never from here)
 */
export function deriveGapEvent(botRun: BotRun, question: string, id: GapId): GapEvent | null {
  const reasonCode = botRun.frame.reasonCode;
  if (!isGapReasonCode(reasonCode)) return null;
  return {
    id,
    workspaceId: botRun.workspaceId,
    botId: botRun.botId,
    conversationId: botRun.conversationId,
    botRunId: botRun.id,
    versionId: botRun.snapshot.versionId,
    question,
    reasonCode,
    topScore: botRun.frame.retrieval.topScore,
    threshold: botRun.frame.retrieval.threshold,
    createdAt: botRun.createdAt,
  };
}
