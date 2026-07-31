/**
 * Everything the Overview shows, derived in one place.
 *
 * ── The rule this file exists to enforce ─────────────────────────────────────
 * Every number on the landing screen comes from `core/gaps/metrics.ts`. Nothing is computed
 * inline in a component, and nothing is estimated. That module's header lists what is
 * deliberately absent — revenue at risk, recovered sales, confidence percentages, forecast
 * volume — and their absence is a product decision, not an oversight: a figure we invented
 * standing next to figures we counted makes the counted ones untrustworthy too.
 *
 * This module only rearranges. It joins clusters to their volumes, scopes clusters to the
 * analysis run that produced them, and picks the evaluation run that judged what is live.
 */

import { computeGapMetrics, type ClusterVolume, type GapMetrics } from '@/core/gaps';
import type {
  AnalysisRun,
  AuditEvent,
  EvalRun,
  EvalSuiteVersion,
  GapCluster,
} from '@/core/types';
import type { WorkspaceSnapshot } from '@/lib/workspace/contract';
import { newestRunForVersion, passCountFor } from '@/features/deployments/lib/model';

/** How many clusters the call-to-action shows before it starts saying "and N more". */
export const ATTENTION_LIMIT = 4;
/** Exemplars per cluster. Two is enough to recognise a pattern and few enough to scan. */
export const EXEMPLAR_LIMIT = 2;
export const RECENT_ACTIVITY_LIMIT = 8;

export interface AttentionItem {
  cluster: GapCluster;
  gapCount: number;
  /** Share of ALL recorded gaps. A share of questions — never a share of revenue. */
  shareOfGaps: number;
  exemplars: string[];
  suggestedFactKeys: string[];
  singleton: boolean;
  lastSeen: string | null;
  /** A patch already exists for this cluster, so the action is "open it", not "draft it". */
  hasPatch: boolean;
}

export interface SuiteStanding {
  passed: number;
  total: number;
  run: EvalRun;
  /** Which side of the run judged the live version. */
  side: 'base' | 'candidate';
}

export interface ConversationCounts {
  total: number;
  seeded: number;
  live: number;
}

export interface OverviewModel {
  metrics: GapMetrics;
  /** The run the clusters below belong to. Clusters are frozen per run and never rewritten. */
  latestAnalysis: AnalysisRun | null;
  clusterCount: number;
  openClusterCount: number;
  attention: AttentionItem[];
  hiddenOpenClusters: number;
  conversations: ConversationCounts;
  /** Null when no evaluation has judged the live version yet. Not a zero — an absence. */
  suite: SuiteStanding | null;
  suiteVersion: EvalSuiteVersion | null;
  recentActivity: AuditEvent[];
}

export function buildOverview(data: WorkspaceSnapshot): OverviewModel {
  // Clusters accumulate across analysis runs, because a run never edits an earlier one. The
  // Overview reports the NEWEST run only — mixing runs would double-count the same gap under
  // two labels and turn "open clusters" into a number that grows every time you re-analyse.
  const latestAnalysis =
    data.analysisRuns.length > 0 ? data.analysisRuns[data.analysisRuns.length - 1] : null;
  const scoped = latestAnalysis
    ? data.clusters.filter((c) => c.analysisRunId === latestAnalysis.id)
    : [];

  const metrics = computeGapMetrics({
    gaps: data.gaps,
    clusters: scoped,
    totalBotRuns: data.botRuns.length,
  });

  const volumeById = new Map<string, ClusterVolume>(
    metrics.clusterVolumes.map((v) => [String(v.clusterId), v])
  );
  const patchedClusterIds = new Set<string>(data.patches.map((p) => String(p.clusterId)));

  const open = scoped.filter((c) => c.status === 'open');
  const ranked: AttentionItem[] = open
    .map((cluster) => {
      const volume = volumeById.get(String(cluster.id));
      return {
        cluster,
        gapCount: volume?.gapCount ?? cluster.memberGapIds.length,
        shareOfGaps: volume?.shareOfGaps ?? 0,
        exemplars: cluster.exemplarQuestions.slice(0, EXEMPLAR_LIMIT),
        suggestedFactKeys: cluster.suggestedFactKeys.map(String),
        singleton: volume?.singleton ?? cluster.memberGapIds.length === 1,
        lastSeen: volume?.lastSeen ? String(volume.lastSeen) : null,
        hasPatch: patchedClusterIds.has(String(cluster.id)),
      };
    })
    // Volume first, then label, so the order is total and stable across renders.
    .sort((a, b) => b.gapCount - a.gapCount || compare(a.cluster.label, b.cluster.label));

  const suiteVersion = currentSuiteVersion(data);
  const judged = newestRunForVersion(data.evalRuns, data.deployment.primaryVersionId);
  const suite: SuiteStanding | null = judged
    ? { ...passCountFor(judged), run: judged.run, side: judged.side }
    : null;

  return {
    metrics,
    latestAnalysis,
    clusterCount: scoped.length,
    openClusterCount: open.length,
    attention: ranked.slice(0, ATTENTION_LIMIT),
    hiddenOpenClusters: Math.max(0, ranked.length - ATTENTION_LIMIT),
    conversations: countConversations(data),
    suite,
    suiteVersion,
    recentActivity: [...data.audit].reverse().slice(0, RECENT_ACTIVITY_LIMIT),
  };
}

/**
 * Seeded vs live is worth splitting on the landing screen. The corpus is a labelled scenario
 * dataset; anything you typed into the playground yourself is not, and the tile should not
 * quietly fold the two together.
 */
function countConversations(data: WorkspaceSnapshot): ConversationCounts {
  let seeded = 0;
  let live = 0;
  for (const c of data.conversations) {
    if (c.dataOrigin === 'live') live += 1;
    else seeded += 1;
  }
  return { total: data.conversations.length, seeded, live };
}

function currentSuiteVersion(data: WorkspaceSnapshot): EvalSuiteVersion | null {
  const suite = data.suites[0];
  if (!suite) return null;
  return data.suiteVersions.find((v) => v.id === suite.currentVersionId) ?? null;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ═══════════════════════════ trend summary ═══════════════════════════

export interface TrendSummary {
  days: number;
  total: number;
  busiest: { date: string; count: number } | null;
  first: string | null;
  last: string | null;
}

/**
 * A sentence the chart can be read without. Charts are not accessible to everyone and are not
 * visible in a text-only context, so the same facts are stated in prose beside it.
 */
export function summariseTrend(metrics: GapMetrics): TrendSummary {
  const daily = metrics.daily;
  if (daily.length === 0) {
    return { days: 0, total: 0, busiest: null, first: null, last: null };
  }
  let busiest = daily[0];
  for (const day of daily) if (day.count > busiest.count) busiest = day;
  return {
    days: daily.length,
    total: daily.reduce((sum, d) => sum + d.count, 0),
    busiest,
    first: daily[0].date,
    last: daily[daily.length - 1].date,
  };
}
