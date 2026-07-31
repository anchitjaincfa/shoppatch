/**
 * ShopPatch runtime — public surface.
 *
 * `runTurn` is a pure function of (immutable manifest snapshot, pinned revocation overlay,
 * conversation state, message). No clock, no randomness, no network, no model. Run it twice on
 * the same input and you get byte-identical output; that is what makes an eval run
 * reproducible and a regression provable rather than anecdotal.
 */

import type { RuntimeInput, RuntimeOutput } from '@/core/types';
import { decideTurn, type RuntimeOptions } from './decide';

export function runTurn(input: RuntimeInput, options: RuntimeOptions = {}): RuntimeOutput {
  return decideTurn(input, options);
}

// ── decision policy ──
export { decideTurn, PRODUCT_TEMPLATE_TOPICS, type RuntimeOptions } from './decide';

// ── retrieval ──
export {
  buildSearchIndex,
  searchArticles,
  searchableText,
  compareIds,
  type ScoredArticle,
  type SearchDocument,
  type SearchIndex,
} from './retrieval';

// ── the trusted renderer ──
export {
  buildCopyIndex,
  citationOf,
  citationsOf,
  formatFactValue,
  formatList,
  formatMoney,
  formatProductField,
  renderNodes,
  renderText,
  type RenderContext,
} from './render';

// ── facts ──
export {
  createFactResolver,
  factsBySlot,
  firstFailure,
  gapReasonForFailure,
  isValueHashConsistent,
  isRenderableFactValue,
  requiredFactSlots,
  resolveArticleFacts,
  selectSnapshot,
  MAX_FACT_TEXT_LENGTH,
  valueHashScopes,
  UNBOUND_FACT_KEY,
  type FactFailure,
  type FactResolver,
} from './facts';

// ── slots, intent, products, guardrails, acts ──
export { extractSlots, sortRecord, type SlotExtraction } from './slots';
export {
  classifyIntent,
  INTENT_CONTINUATION,
  INTENT_ESCALATION,
  INTENT_GENERAL,
  INTENT_OBJECTION,
  INTENT_UNKNOWN,
  type IntentResult,
  type ObjectionMatch,
  type EscalationMatch,
} from './intent';
export {
  matchProducts,
  preservesSubstitutionInvariants,
  productDefect,
  productContentHashScopes,
  isProductContentHashConsistent,
  type ProductMatch,
  type SubstitutionPolicy,
} from './products';
export {
  CLAIM_TOPICS,
  MAX_RENDERABLE_TEXT_LENGTH,
  SKU_PATTERN,
  findClaims,
  findUngroundedClaims,
  screenProductText,
  type ClaimFinding,
  type ClaimTopic,
} from './claims';
export {
  manifestErrors,
  validateManifest,
  type ManifestIssue,
  type ManifestIssueCode,
} from './validate';
export { applyGuardrails, armedEscalationTriggerIds, type GuardrailVerdict } from './guardrails';
export { actsForAction, deriveActs } from './acts';

// ── copy contract & errors ──
export {
  COPY_ROLE_CANDIDATES,
  FALLBACK_ROLE_BY_REASON,
  REQUIRED_COPY_IDS,
  copyForRole,
  fallbackCopyFor,
  optionalCopyForRole,
  type CopyOverrides,
  type CopyRole,
} from './copy';
export { RuntimeManifestError } from './errors';

// ── tokenizer (shared by every text-matching module) ──
export { STOPWORDS, containsTerm, matchTerms, phrase, tokenize, tokenizeAll } from './tokenize';
