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
 */

import { DEFAULT_GAP_ANALYSIS_CONFIG, runAnalysis } from '@/core/gaps';
import { IdFactory, conversationId, idempotencyKey } from '@/core/ids';
import { buildSearchIndex, runTurn, type SearchIndex } from '@/core/runtime';
import type { Seed } from '@/core/seed';
import type {
  Conversation,
  ConversationState,
  DemoWorkspaceStore,
  Message,
  RuntimeSnapshotRef,
  SlotName,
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

export interface BootstrapReport {
  conversations: number;
  turns: number;
  gaps: number;
  clusters: number;
  /** Non-fatal problems. A bootstrap that hit one still produced a usable workspace. */
  warnings: string[];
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

/**
 * Seeds `store` from `seed`. Safe to call on a partially-seeded store; safe to call twice.
 *
 * @returns what was written, plus any non-fatal warnings worth showing.
 */
export async function bootstrapWorkspace(input: BootstrapInput): Promise<BootstrapReport> {
  const { store, seed, setClock, onProgress } = input;
  const warnings: string[] = [];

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
      warnings.push(`source ${source.id}: ${res.message}`);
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
      warnings.push(`fact ${fact.key}@${fact.revision}: ${res.message}`);
    }
    if (completed % 4 === 0) report('facts', `Loading the attested fact ledger…`);
  }

  // ── 3. the frozen eval suite ──────────────────────────────────────────────
  report('suite', `Publishing the frozen regression suite (${seed.suiteVersion.scenarios.length} scenarios)…`);
  {
    const res = await store.publishSuiteVersion(seed.suiteVersion);
    completed += 1;
    if (!res.ok && !isAlreadyPresent(res.code)) {
      warnings.push(`suite version ${seed.suiteVersion.id}: ${res.message}`);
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

    const id = conversationId(`cnv_${script.externalId}`);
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
      warnings.push(`conversation ${script.externalId}: ${started.message}`);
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
        warnings.push(`turn ${script.externalId}#${turn}: ${recorded.message}`);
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
    if (!saved.ok) warnings.push(`analysis: ${saved.message}`);
    else clusterCount = result.clusters.length;
  } else {
    clusterCount = (await store.listClusters()).length;
  }

  completed += 1;
  setClock(Date.now());
  report('done', 'Workspace ready.');

  return {
    conversations: scripts.length,
    turns,
    gaps: gaps.length,
    clusters: clusterCount,
    warnings,
  };
}
