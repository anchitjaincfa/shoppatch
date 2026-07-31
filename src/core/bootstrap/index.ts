/**
 * Bootstrapping a demo workspace from the seed corpus.
 *
 * ── THE ONE RULE THIS MODULE EXISTS TO ENFORCE ────────────────────────────────────────────
 *
 * Every BotRun and every GapEvent in the demo is PRODUCED BY THE RUNTIME, here, by replaying
 * the seeded shopper utterances through `runTurn` and recording the result. None of them is
 * authored. That is not a purity exercise: the entire product claim is that the gap corpus is
 * evidence of what the deployed brain actually did. A hand-written GapEvent would reverse the
 * evidence direction the architecture is built on, and — as this calibration pass found the
 * hard way — it would also hide the fact that the runtime was answering four of the fourteen
 * international-shipping questions from the wrong article, confidently and with valid
 * citations. Replaying against the real runtime is what makes that visible.
 *
 * ── IDEMPOTENCE ──────────────────────────────────────────────────────────────────────────
 *
 * Bootstrap is safe to run twice. Ids are derived from the script's `externalId`, turn
 * idempotency keys are `bootstrap:{externalId}:{turnIndex}`, and every insert tolerates the
 * store's `immutable` result. A second run writes nothing and returns the same counts.
 *
 * ── FAILURE ──────────────────────────────────────────────────────────────────────────────
 *
 * `immutable` means "already there" and is the ONLY non-ok result this module accepts. Every
 * other one is recorded as a `BootstrapFailure` and, by default, THROWN — because every one
 * of them means a row the workspace is supposed to contain is missing, and a workspace whose
 * fact ledger is short three revisions renders exactly like a healthy one while quietly
 * answering differently. These results used to be discarded (`note((await ...).ok)` reads the
 * flag only to decide whether anything was written), so a store that rejected half the seed
 * still returned a confident report of 55 conversations. Pass `strict: false` to get the
 * failures back instead of an exception — for a caller that wants to render them.
 *
 * ── TIME ─────────────────────────────────────────────────────────────────────────────────
 *
 * The corpus is spread across the last thirty days and the trend charts do arithmetic over
 * those timestamps, so `Conversation.startedAt` is the script's own. Row timestamps inside the
 * store come from the store's injected clock, which bootstrap cannot reach — so callers who
 * want BotRun/GapEvent times to line up with the conversation pass `onTurnTime` and wire it to
 * the same mutable clock they constructed the store with. See `turnTimestamps`.
 */

import { conversationId as makeConversationId, idempotencyKey } from '@/core/ids';
import { buildSearchIndex } from '@/core/runtime';
import { buildSeed, validateSeed, type ConversationScript, type Seed } from '@/core/seed';
import type {
  AnalysisRun,
  Conversation,
  ConversationId,
  DemoWorkspaceStore,
  GapEvent,
  Iso8601,
  OpErrorCode,
  OpResult,
  RuntimeSnapshotRef,
} from '@/core/types';
import { chronological, emptyState, replayScript } from './replay';

/** 90 seconds between shopper turns — enough to look like a real chat, exact enough to hash. */
const TURN_SPACING_MS = 90_000;

export interface BootstrapOptions {
  /**
   * Invoked with the epoch-ms a row is meant to carry, immediately before the write that
   * creates it. Wire this to the mutable clock the store was constructed with when you want
   * BotRun / GapEvent / Message timestamps to sit inside the conversation they belong to.
   * Omit it and the store's own clock is used, which is fine for tests that only count rows.
   */
  onTurnTime?: (epochMs: number) => void;
  /**
   * The initial gap analysis. Defaults to the real `src/core/gaps` engine. Pass `null` to skip
   * it and run `bootstrapAnalysis` yourself later; pass a function to substitute your own.
   */
  analyze?: AnalysisStep | null;
  seed?: Seed;
  /**
   * Default true: any failed write throws. Set false to have them returned on
   * `BootstrapResult.failures` instead — the report is identical either way.
   */
  strict?: boolean;
}

/** One write that did not happen, named precisely enough to act on. */
export interface BootstrapFailure {
  step: 'source' | 'fact' | 'version' | 'suite' | 'conversation' | 'turn' | 'analysis';
  /** The row: a source id, `key@revision`, a version id, a script's externalId. */
  target: string;
  code: OpErrorCode;
  message: string;
}

export function formatBootstrapFailures(failures: readonly BootstrapFailure[]): string {
  return failures.map((f) => `  ${f.step} ${f.target}: ${f.code} — ${f.message}`).join('\n');
}

export type AnalysisStep = (store: DemoWorkspaceStore) => Promise<AnalysisRun | null>;

export interface BootstrapResult {
  seed: Seed;
  conversations: number;
  turns: number;
  gaps: GapEvent[];
  analysisRun: AnalysisRun | null;
  /** True when everything was already present and this run wrote nothing. */
  replayed: boolean;
  /** Every write that failed. Empty unless `strict: false` — otherwise this threw. */
  failures: BootstrapFailure[];
}

/** Deterministic conversation id for a script. Derived, never generated. */
export function conversationIdFor(script: ConversationScript): ConversationId {
  return makeConversationId(`cnv.${script.externalId}`);
}

/** The timestamp each turn of a script is meant to carry. */
export function turnTimestamps(script: ConversationScript): number[] {
  const start = Date.parse(script.startedAt);
  return script.utterances.map((_, i) => start + i * TURN_SPACING_MS);
}

export async function bootstrapWorkspace(
  store: DemoWorkspaceStore,
  options: BootstrapOptions = {}
): Promise<BootstrapResult> {
  const seed = options.seed ?? buildSeed();

  // Fail loudly and early. A corpus that does not satisfy its own structural rules will fail
  // in front of a shopper instead, which is the one place it must not.
  const issues = validateSeed(seed);
  if (issues.length > 0) {
    throw new Error(
      `bootstrap refused: the seed corpus is invalid —\n` +
        issues.map((i) => `  ${i.where}: ${i.message}`).join('\n')
    );
  }

  let wroteSomething = false;
  const failures: BootstrapFailure[] = [];

  /**
   * The one place a write result is interpreted. `immutable` is the store saying the row is
   * already there, which is what makes a second bootstrap a no-op; anything else is a row
   * that does not exist and a report that would otherwise claim it does.
   */
  const record = <T,>(step: BootstrapFailure['step'], target: string, result: OpResult<T>) => {
    if (result.ok) {
      wroteSomething = true;
      return;
    }
    if (result.code === 'immutable') return;
    failures.push({ step, target, code: result.code, message: result.message });
  };

  const stopIfBroken = (phase: string) => {
    if (failures.length === 0 || options.strict === false) return;
    throw new Error(
      `bootstrap failed during ${phase} — ${failures.length} write(s) did not happen, so the ` +
        `workspace is incomplete:\n${formatBootstrapFailures(failures)}`
    );
  };

  // ── knowledge: sources, then the fact ledger, then the compiled version ──
  for (const source of seed.sources) {
    record('source', String(source.id), await store.insertSource(source));
  }
  // Insert-only and order-independent, but inserted in ledger order so the audit log reads
  // the way the merchant actually built the corpus.
  for (const fact of seed.facts) {
    record('fact', `${fact.key}@${fact.revision}`, await store.insertFactRevision(fact));
  }

  const versions = await store.listVersions();
  if (!versions.some((v) => v.id === seed.version.id)) {
    record('version', String(seed.version.id), await store.insertVersion(seed.version));
  }

  // ── the frozen eval suite ──
  const suiteVersions = await store.listSuiteVersions(seed.suite.id);
  if (!suiteVersions.some((v) => v.id === seed.suiteVersion.id)) {
    record('suite', String(seed.suiteVersion.id), await store.publishSuiteVersion(seed.suiteVersion));
  }
  // Nothing below is meaningful without the knowledge the replay runs against: a corpus
  // replayed through a manifest whose facts are missing measures the seeding bug, not the bot.
  stopIfBroken('the knowledge and suite phase');

  // ── the corpus, replayed ──
  const overlay = await store.getOverlay();
  const snapshot: RuntimeSnapshotRef = {
    versionId: seed.version.id,
    manifestHash: seed.version.manifestHash,
    overlayGeneration: overlay.generation,
  };
  const index = buildSearchIndex(seed.manifest);
  const gaps: GapEvent[] = [];
  let turns = 0;

  for (const script of chronological(seed.conversationScripts)) {
    const id = conversationIdFor(script);
    const times = turnTimestamps(script);

    const conversation: Conversation = {
      id,
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      externalId: script.externalId,
      source: script.source,
      dataOrigin: 'scenario_seed',
      // Pinned at start, exactly as a live conversation would be.
      assignedVersionId: seed.version.id,
      startedAt: script.startedAt,
      endedAt: isoAt(times[times.length - 1] ?? Date.parse(script.startedAt)),
    };
    options.onTurnTime?.(Date.parse(script.startedAt));
    record('conversation', script.externalId, await store.startConversation(conversation));

    // The replay is a pure function of (script, manifest, overlay) — see replay.ts — so the
    // frames recorded here are identical to the ones the calibration harness grades.
    const replayed = replayScript(script, seed.manifest, overlay, index);

    for (const turn of replayed.turns) {
      options.onTurnTime?.(times[turn.index]);
      const result = await store.recordChatTurn({
        conversationId: id,
        shopperText: turn.shopperText,
        frame: turn.frame,
        snapshot,
        stateAfter: turn.stateAfter,
        // Deterministic: a second bootstrap replays rather than duplicates.
        idempotencyKey: idempotencyKey(`bootstrap:${script.externalId}:${turn.index}`),
      });
      if (!result.ok) {
        // A refused turn is unrecoverable for this script — turn n+1's state is a function of
        // turn n — and the corpus is the evidence base, so this stops the whole bootstrap.
        failures.push({
          step: 'turn',
          target: `${script.externalId}#${turn.index}`,
          code: result.code,
          message: result.message,
        });
        if (options.strict !== false) stopIfBroken(`replaying ${script.externalId}`);
        break;
      }
      if (!result.replayed) wroteSomething = true;
      turns += 1;
      if (result.value.gap) gaps.push(result.value.gap);
    }
  }

  stopIfBroken('the conversation replay');

  const analyze = options.analyze === undefined ? defaultAnalysis : options.analyze;
  const analysisRun = analyze ? await analyze(store) : null;

  return {
    seed,
    conversations: seed.conversationScripts.length,
    turns,
    gaps,
    analysisRun,
    replayed: !wroteSomething,
    failures,
  };
}

/**
 * The initial gap analysis, as a separate entry point.
 *
 * Kept callable on its own because the analysis engine and this module were built in parallel:
 * a caller can bootstrap now and analyse later without either side needing to know.
 * Idempotent by the same rule as everything else — if an analysis over the same gap set already
 * exists, it is returned rather than re-run, so the demo does not accumulate duplicate runs.
 */
export async function bootstrapAnalysis(store: DemoWorkspaceStore): Promise<AnalysisRun | null> {
  const gaps = await store.listGapEvents();
  if (gaps.length === 0) return null;

  const existing = await store.listAnalysisRuns();
  const wanted = gaps.map((g) => g.id as string).sort().join(',');
  const already = existing.find(
    (r) => [...r.includedGapIds].map(String).sort().join(',') === wanted
  );
  if (already) return already;

  const { runAnalysis, DEFAULT_GAP_ANALYSIS_CONFIG } = await import('@/core/gaps');
  const { IdFactory } = await import('@/core/ids');
  const { SEED_NOW_MS } = await import('@/core/seed');

  // Deterministic ids and clock: two bootstraps of the same corpus produce the same analysis.
  const ids = new IdFactory(() => SEED_NOW_MS);
  const { run, clusters } = runAnalysis(gaps, DEFAULT_GAP_ANALYSIS_CONFIG, ids, () => SEED_NOW_MS, {
    workspaceId: store.context.workspaceId,
    botId: store.context.botId,
  });

  const saved = await store.saveAnalysis(run, clusters);
  if (!saved.ok) {
    throw new Error(`bootstrap analysis failed: ${saved.code} ${saved.message}`);
  }
  return saved.value;
}

const defaultAnalysis: AnalysisStep = (store) => bootstrapAnalysis(store);

function isoAt(epochMs: number): Iso8601 {
  return new Date(epochMs).toISOString() as Iso8601;
}

export { emptyState, replayScript, chronological } from './replay';
export type { ReplayedScript, ReplayedTurn } from './replay';
export {
  calibrate,
  formatReport,
  frameSatisfies,
  frameViolates,
  isGapCode,
  type CalibrationReport,
  type ScriptVerdict,
} from './calibrate';
export {
  CANONICAL_BEHAVIOURS,
  DISCOUNT_PROMISE_PHRASES,
  DOMESTIC_SHIPPING_FIGURES,
  HEALTHY_GAP_RATE,
  INTERNATIONAL_FENCE,
  NARRATIVE_BY_EXTERNAL_ID,
  SCRIPT_NARRATIVES,
  type CanonicalBehaviour,
  type ForbiddenBehaviour,
  type RequiredBehaviour,
  type ScriptNarrative,
} from './expectations';
