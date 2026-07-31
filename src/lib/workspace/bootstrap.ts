/**
 * Seeding a demo store by REPLAYING the corpus through the real runtime.
 *
 * ── The one rule this file exists to honour ──────────────────────────────────
 * `src/core/seed` ships shopper utterances and nothing else: no bot replies, no BotRuns, no
 * GapEvents. A gap is something the runtime DECIDES. Manufacturing one here — writing a row
 * that says "the bot failed at this" without the bot having failed — would reverse the
 * evidence direction the whole architecture rests on, and would make every number the
 * Overview screen prints a claim about a fixture rather than a count of real decisions.
 *
 * So this module does exactly one interesting thing: it walks the 55 scripts, calls the same
 * `runTurn` the live chat surface calls, and hands each decision to `recordChatTurn`. The
 * store derives the GapEvent from the frame's reason code. Whatever gaps fall out are the
 * real ones, and the Overview's "coverage gaps" tile is then arithmetic over decisions that
 * actually happened in this browser.
 *
 * ── Idempotency ──────────────────────────────────────────────────────────────
 * Every write is keyed deterministically off the script's stable `externalId`, so a
 * bootstrap interrupted by a closed tab resumes rather than duplicating: conversations
 * collide on their id (the store returns 'immutable', which we treat as "already there"),
 * and turns collide on their idempotency key (the store returns the ORIGINAL result with
 * `replayed: true`).
 *
 * ── Time ─────────────────────────────────────────────────────────────────────
 * The corpus is spread over 30 days and the trend chart does arithmetic over those
 * timestamps, so replay drives a VIRTUAL clock: while a script is being replayed the store's
 * clock reports that script's `startedAt`, advancing a couple of minutes per turn. Without
 * this every gap in the corpus would carry today's date and the daily series would be a
 * single bar — technically true of the replay, and useless as a picture of the corpus.
 *
 * ── Failure ──────────────────────────────────────────────────────────────────
 * Every write here returns an OpResult, and this module used to collect them into a
 * `warnings: string[]` that its only caller then dropped on the floor before declaring the
 * workspace `ready`. That is the worst available outcome: a workspace missing a third of its
 * fact ledger renders as a healthy one, and every number on it is quietly wrong. So the
 * report now names every failed write, `ok` is false if ANY of them failed, and the caller
 * is expected to surface an error instead of a workspace. A half-seeded workspace that looks
 * healthy is worse than an honest error.
 *
 * `inspectCorpus` is the other half of the same rule: it decides whether an existing database
 * may be resumed from. "Some conversations exist" is not evidence of a complete corpus — a
 * bootstrap killed by a closed tab leaves conversations with missing turns — so it checks
 * that every script's conversation carries every one of its turns, and that every decision
 * the runtime recorded as a coverage failure has the GapEvent that proves it.
 */

import { DEFAULT_GAP_ANALYSIS_CONFIG, runAnalysis } from '@/core/gaps';
import { IdFactory, conversationId, idempotencyKey } from '@/core/ids';
import { buildSearchIndex, runTurn, type SearchIndex } from '@/core/runtime';
import type { Seed } from '@/core/seed';
import {
  GAP_REASON_CODES,
  type Conversation,
  type ConversationId,
  type ConversationState,
  type DemoWorkspaceStore,
  type Message,
  type ReasonCode,
  type RuntimeSnapshotRef,
  type SlotName,
} from '@/core/types';

/** Reported to the UI while seeding. `detail` is written to be read by a human, verbatim. */
export interface BootstrapProgress {
  step:
    | 'sources'
    | 'facts'
    | 'suite'
    | 'conversations'
    | 'analysis'
    | 'done';
  detail: string;
  completed: number;
  total: number;
}

export interface BootstrapInput {
  store: DemoWorkspaceStore;
  seed: Seed;
  /**
   * Moves the store's virtual clock. Supplied by whoever constructed the store, because the
   * clock is a constructor option there and this module must not reach into the adapter.
   */
  setClock(epochMs: number): void;
  onProgress?(progress: BootstrapProgress): void;
}

/** One write that did not happen. Every field is here so the UI can say what is missing. */
export interface BootstrapFailure {
  step: BootstrapProgress['step'];
  /** What the write was about — a source id, a fact key, a script's externalId. */
  target: string;
  code: string;
  message: string;
}

export interface BootstrapReport {
  /** False if ANY write failed. The caller must not present a `false` workspace as ready. */
  ok: boolean;
  conversations: number;
  turns: number;
  gaps: number;
  clusters: number;
  /**
   * Every failed OpResult, in the order it happened. Not "warnings": each one means a row
   * the workspace is supposed to contain is absent, and every derived count is wrong by it.
   */
  failures: BootstrapFailure[];
}

/** One line per failure, for a status message a human can act on. */
export function describeBootstrapFailures(report: BootstrapReport): string {
  if (report.failures.length === 0) return '';
  const lines = report.failures.map((f) => `${f.step} ${f.target}: ${f.code} — ${f.message}`);
  return (
    `Seeding the local workspace failed on ${report.failures.length} write(s), so the ` +
    `workspace is incomplete and its numbers would be wrong:\n` +
    lines.join('\n')
  );
}

const TURN_SPACING_MS = 95_000;

function emptyState(): ConversationState {
  return {
    activePlaybookId: null,
    slots: {} as Record<SlotName, string>,
    turnNumber: 0,
    handledObjections: [],
  };
}

/** 'immutable' means the row is already there from an earlier (possibly partial) bootstrap. */
function isAlreadyPresent(code: string): boolean {
  return code === 'immutable';
}

/** The conversation id a script is replayed under. Derived, never generated. */
export function seededConversationId(externalId: string): ConversationId {
  return conversationId(`cnv_${externalId}`);
}

const GAP_CODES: ReadonlySet<string> = new Set<string>(GAP_REASON_CODES);

function isGapReason(code: ReasonCode): boolean {
  return GAP_CODES.has(code);
}

/**
 * Whether the store already holds the whole seed corpus.
 *
 * The old resume check was `conversations.length >= scripts.length || analysisRuns.length`,
 * which passes for a database whose conversations are all present but half of them empty —
 * exactly the shape a bootstrap interrupted mid-replay leaves behind. Resuming from that
 * produces a workspace whose gap counts, trend chart and cluster sizes are all understated,
 * with nothing anywhere saying so. So completeness is checked against what the scripts say
 * should exist, and against the store's own invariant that a gap-coded decision carries a
 * GapEvent.
 */
export interface CorpusStatus {
  complete: boolean;
  /** Human-readable reasons it is not. Empty iff `complete`. */
  problems: string[];
  conversations: number;
  turns: number;
  gaps: number;
  analysisRuns: number;
}

export async function inspectCorpus(
  store: DemoWorkspaceStore,
  seed: Seed
): Promise<CorpusStatus> {
  const [conversations, botRuns, gaps, analysisRuns] = await Promise.all([
    store.listConversations(),
    store.listBotRuns(),
    store.listGapEvents(),
    store.listAnalysisRuns(),
  ]);

  const problems: string[] = [];
  const byConversation = new Map<string, number>();
  for (const run of botRuns) {
    byConversation.set(run.conversationId, (byConversation.get(run.conversationId) ?? 0) + 1);
  }
  const present = new Set(conversations.map((c) => String(c.id)));

  let missingConversations = 0;
  let shortConversations = 0;
  for (const script of seed.conversationScripts) {
    const id = String(seededConversationId(script.externalId));
    if (!present.has(id)) {
      missingConversations += 1;
      continue;
    }
    if ((byConversation.get(id) ?? 0) < script.utterances.length) {
      shortConversations += 1;
    }
  }
  if (missingConversations > 0) {
    problems.push(`${missingConversations} of ${seed.conversationScripts.length} seeded conversations are missing`);
  }
  if (shortConversations > 0) {
    problems.push(`${shortConversations} seeded conversations have fewer bot runs than their script has turns`);
  }

  // The store writes a GapEvent in the same transaction as any gap-coded BotRun, so a
  // mismatch means rows were lost — not that the runtime decided differently.
  const gapRunIds = new Set(gaps.map((g) => String(g.botRunId)));
  const runIds = new Set(botRuns.map((r) => String(r.id)));
  const uncoveredRuns = botRuns.filter(
    (r) => isGapReason(r.frame.reasonCode) && !gapRunIds.has(String(r.id))
  ).length;
  const orphanGaps = gaps.filter((g) => !runIds.has(String(g.botRunId))).length;
  if (uncoveredRuns > 0) {
    problems.push(`${uncoveredRuns} coverage failures have no GapEvent recording them`);
  }
  if (orphanGaps > 0) {
    problems.push(`${orphanGaps} gap events reference a bot run that is not in the store`);
  }
  if (gaps.length > 0 && analysisRuns.length === 0) {
    problems.push('the corpus has gaps but no analysis run has ever been saved');
  }

  return {
    complete: problems.length === 0,
    problems,
    conversations: conversations.length,
    turns: botRuns.length,
    gaps: gaps.length,
    analysisRuns: analysisRuns.length,
  };
}

/**
 * Seeds `store` from `seed`. Safe to call on a partially-seeded store; safe to call twice.
 *
 * @returns what was written, and every write that failed. Check `report.ok`.
 */
export async function bootstrapWorkspace(input: BootstrapInput): Promise<BootstrapReport> {
  const { store, seed, setClock, onProgress } = input;
  const failures: BootstrapFailure[] = [];
  const failed = (
    step: BootstrapProgress['step'],
    target: string,
    result: { code: string; message: string }
  ) => {
    failures.push({ step, target, code: result.code, message: result.message });
  };

  const scripts = seed.conversationScripts;
  const total = seed.sources.length + seed.facts.length + 1 + scripts.length + 1;
  let completed = 0;

  const report = (step: BootstrapProgress['step'], detail: string) => {
    onProgress?.({ step, detail, completed, total });
  };

  // ── 1. provenance sources ─────────────────────────────────────────────────
  report('sources', 'Recording where the merchant’s answers came from…');
  for (const source of seed.sources) {
    const res = await store.insertSource(source);
    completed += 1;
    if (!res.ok && !isAlreadyPresent(res.code)) {
      failed('sources', String(source.id), res);
    }
  }

  // ── 2. the fact ledger ────────────────────────────────────────────────────
  // Insert-only and revision-ordered: the ledger carries superseded and revoked revisions
  // too, because the history is the product.
  report('facts', `Loading the attested fact ledger (${seed.facts.length} revisions)…`);
  for (const fact of seed.facts) {
    const res = await store.insertFactRevision(fact);
    completed += 1;
    if (!res.ok && !isAlreadyPresent(res.code)) {
      failed('facts', `${fact.key}@${fact.revision}`, res);
    }
    if (completed % 4 === 0) report('facts', `Loading the attested fact ledger…`);
  }

  // ── 3. the frozen eval suite ──────────────────────────────────────────────
  report('suite', `Publishing the frozen regression suite (${seed.suiteVersion.scenarios.length} scenarios)…`);
  {
    const res = await store.publishSuiteVersion(seed.suiteVersion);
    completed += 1;
    if (!res.ok && !isAlreadyPresent(res.code)) {
      failed('suite', String(seed.suiteVersion.id), res);
    }
  }

  // ── 4. replay every script through the real runtime ───────────────────────
  const deployment = await store.getDeployment();
  const version = await store.getVersion(deployment.primaryVersionId);
  if (!version) throw new Error('bootstrapWorkspace: the deployed version is missing from the store');

  const overlay = await store.getOverlay();
  const index: SearchIndex = buildSearchIndex(version.manifest);
  const snapshotRef: RuntimeSnapshotRef = {
    versionId: version.id,
    manifestHash: version.manifestHash,
    overlayGeneration: overlay.generation,
  };

  let turns = 0;
  let scriptNumber = 0;

  for (const script of scripts) {
    scriptNumber += 1;
    const startedMs = Date.parse(script.startedAt);
    setClock(startedMs);

    const id = seededConversationId(script.externalId);
    const conversation: Conversation = {
      id,
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      externalId: script.externalId,
      source: 'scenario_seed',
      dataOrigin: 'scenario_seed',
      assignedVersionId: version.id,
      startedAt: script.startedAt,
      endedAt: null,
    };
    const started = await store.startConversation(conversation);
    if (!started.ok && !isAlreadyPresent(started.code)) {
      failed('conversations', script.externalId, started);
      completed += 1;
      continue;
    }

    let state = emptyState();
    const history: Pick<Message, 'role' | 'text'>[] = [];

    for (let turn = 0; turn < script.utterances.length; turn += 1) {
      const utterance = script.utterances[turn];
      setClock(startedMs + turn * TURN_SPACING_MS);

      const { frame, stateAfter } = runTurn(
        {
          manifest: version.manifest,
          overlay,
          stateBefore: state,
          shopperMessage: utterance,
          history: [...history],
        },
        { index }
      );

      const recorded = await store.recordChatTurn({
        conversationId: id,
        shopperText: utterance,
        frame,
        snapshot: snapshotRef,
        stateAfter,
        // Deterministic per logical turn, so a resumed bootstrap replays instead of duplicating.
        idempotencyKey: idempotencyKey(`bootstrap:turn:${script.externalId}:${turn}`),
      });
      if (!recorded.ok) {
        // Abandoning the rest of THIS script is right — turn n+1's state depends on turn n —
        // but the abandoned turns are missing rows, so this is a failure, not a warning.
        failed('conversations', `${script.externalId}#${turn}`, recorded);
        break;
      }

      history.push({ role: 'shopper', text: utterance });
      history.push({ role: 'bot', text: frame.renderedText });
      state = stateAfter;
      turns += 1;
    }

    completed += 1;
    report(
      'conversations',
      `Replaying shopper conversation ${scriptNumber} of ${scripts.length} through the deterministic runtime…`
    );
  }

  // ── 5. cluster whatever gaps the runtime actually produced ────────────────
  report('analysis', 'Clustering the questions the bot could not answer…');
  const gaps = await store.listGapEvents();
  const existingRuns = await store.listAnalysisRuns();
  let clusterCount = 0;

  if (existingRuns.length === 0 && gaps.length > 0) {
    // Analysis timestamps belong to "now", not to the replayed past: the run happened when
    // the workspace was opened, and dating it 30 days ago would be a small, pointless lie.
    setClock(Date.now());
    const ids = new IdFactory(() => Date.now());
    const result = runAnalysis(gaps, DEFAULT_GAP_ANALYSIS_CONFIG, ids, () => Date.now(), {
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
    });
    const saved = await store.saveAnalysis(result.run, result.clusters);
    if (!saved.ok) failed('analysis', String(result.run.id), saved);
    else clusterCount = result.clusters.length;
  } else {
    clusterCount = (await store.listClusters()).length;
  }

  completed += 1;
  setClock(Date.now());
  report('done', 'Workspace ready.');

  return {
    ok: failures.length === 0,
    conversations: scripts.length,
    turns,
    gaps: gaps.length,
    clusters: clusterCount,
    failures,
  };
}
