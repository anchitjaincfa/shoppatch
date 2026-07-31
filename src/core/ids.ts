/**
 * Serial-owned. Branded-id constructors and a deterministic id generator.
 *
 * Determinism matters: the seed corpus, eval runs and hashes must be byte-identical on
 * every machine and every reload, so nothing here may use Math.random() or Date.now()
 * except through an explicitly injected clock/counter.
 */

import type {
  ActorId,
  AnalysisRunId,
  ArticleId,
  BotId,
  BotRunId,
  Bps,
  ClusterId,
  ContentHash,
  ConversationId,
  CopyId,
  EvalRunId,
  FactId,
  FactKey,
  GapId,
  IdempotencyKey,
  Iso8601,
  MessageId,
  PatchId,
  PlaybookId,
  PolicyTaskId,
  ProductId,
  ScenarioId,
  SegmentId,
  SlotName,
  SourceId,
  SuiteId,
  SuiteVersionId,
  TemplateId,
  TemplateSlot,
  TransitionId,
  VersionId,
  WorkspaceId,
} from './types';

// ── unchecked casts, one place, so the rest of the codebase stays honest ──
const cast = <T>(s: string): T => s as unknown as T;

export const workspaceId = (s: string) => cast<WorkspaceId>(s);
export const botId = (s: string) => cast<BotId>(s);
export const factId = (s: string) => cast<FactId>(s);
export const articleId = (s: string) => cast<ArticleId>(s);
export const templateId = (s: string) => cast<TemplateId>(s);
export const copyId = (s: string) => cast<CopyId>(s);
export const productId = (s: string) => cast<ProductId>(s);
export const playbookId = (s: string) => cast<PlaybookId>(s);
export const versionId = (s: string) => cast<VersionId>(s);
export const conversationId = (s: string) => cast<ConversationId>(s);
export const messageId = (s: string) => cast<MessageId>(s);
export const botRunId = (s: string) => cast<BotRunId>(s);
export const gapId = (s: string) => cast<GapId>(s);
export const clusterId = (s: string) => cast<ClusterId>(s);
export const analysisRunId = (s: string) => cast<AnalysisRunId>(s);
export const patchId = (s: string) => cast<PatchId>(s);
export const suiteId = (s: string) => cast<SuiteId>(s);
export const suiteVersionId = (s: string) => cast<SuiteVersionId>(s);
export const scenarioId = (s: string) => cast<ScenarioId>(s);
export const evalRunId = (s: string) => cast<EvalRunId>(s);
export const transitionId = (s: string) => cast<TransitionId>(s);
export const policyTaskId = (s: string) => cast<PolicyTaskId>(s);
export const sourceId = (s: string) => cast<SourceId>(s);
export const segmentId = (s: string) => cast<SegmentId>(s);
export const factKey = (s: string) => cast<FactKey>(s);
export const slotName = (s: string) => cast<SlotName>(s);
export const templateSlot = (s: string) => cast<TemplateSlot>(s);
export const contentHash = (s: string) => cast<ContentHash>(s);
export const actorId = (s: string) => cast<ActorId>(s);
export const idempotencyKey = (s: string) => cast<IdempotencyKey>(s);
export const iso = (s: string) => cast<Iso8601>(s);

/** Validated at construction — `canaryBps: -50` or `25000` is not representable downstream. */
export function bps(n: number): Bps {
  if (!Number.isInteger(n) || n < 0 || n > 10000) {
    throw new RangeError(`bps must be an integer in [0, 10000], got ${n}`);
  }
  return cast<Bps>(n as unknown as string);
}

/**
 * Monotonic, collision-free, deterministic per store instance.
 * Format: `${prefix}_${epochMillisBase36}${counterBase36}` — sortable by creation order.
 */
export class IdFactory {
  private counter = 0;
  constructor(private readonly now: () => number = () => Date.now()) {}

  next(prefix: string): string {
    const t = this.now().toString(36).padStart(9, '0');
    const c = (this.counter++).toString(36).padStart(4, '0');
    return `${prefix}_${t}${c}`;
  }
}

/** Deterministic factory for seeds and tests: ids depend only on call order. */
export function deterministicIdFactory(seedEpochMs = 1_760_000_000_000): IdFactory {
  let tick = 0;
  return new IdFactory(() => seedEpochMs + tick++);
}

export function nowIso(clock: () => number = () => Date.now()): Iso8601 {
  return iso(new Date(clock()).toISOString());
}
