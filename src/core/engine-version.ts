/**
 * Serial-owned. Bump the relevant field whenever the corresponding algorithm changes
 * behaviour — a change to intent detection, slot extraction, rendering or guardrail
 * evaluation can alter output with an unchanged brain hash, and every BotRun/EvalRun
 * records these so that "reproducible" is checkable rather than asserted.
 */

import type { EngineVersions } from './types';

export const ENGINE: EngineVersions = {
  retriever: 'bm25-1.0.0',
  renderer: 'segments-1.0.0',
  slotExtractor: 'cue-1.0.0',
  guardrails: 'guardrails-1.0.0',
  assertions: 'assert-1.0.0',
};
