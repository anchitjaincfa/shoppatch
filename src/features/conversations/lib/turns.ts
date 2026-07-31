/**
 * Ties a bot message back to the run that produced it, the gap it may have recorded, and the
 * cluster that gap joined — the three things a transcript row needs to explain itself.
 */

import type { WorkspaceSnapshot } from '@/lib/workspace/contract';
import type { BotRun, GapCluster, GapEvent, Message } from '@/core/types';
import { clusterForGap, gapsByBotRun } from './derive';

export interface TurnContext {
  run: BotRun;
  gap: GapEvent | null;
  cluster: GapCluster | null;
  /** 1-based index of this bot turn within the conversation. */
  turnNumber: number;
  /** The shopper message the run answered. */
  shopperText: string | null;
}

export function buildTurnContexts(input: {
  snapshot: WorkspaceSnapshot;
  runs: BotRun[];
  messages: Message[];
}): Map<string, TurnContext> {
  const { snapshot, runs, messages } = input;
  const byId = new Map<string, Message>();
  for (const m of messages) byId.set(String(m.id), m);

  const convGaps = snapshot.gaps.filter((g) =>
    runs.some((r) => String(r.id) === String(g.botRunId))
  );
  const gapIndex = gapsByBotRun(convGaps);

  const map = new Map<string, TurnContext>();
  runs.forEach((run, i) => {
    const gap = gapIndex.get(String(run.id)) ?? null;
    map.set(String(run.outputMessageId), {
      run,
      gap,
      cluster: gap ? clusterForGap(snapshot, String(gap.id)) : null,
      turnNumber: i + 1,
      shopperText: byId.get(String(run.inputMessageId))?.text ?? null,
    });
  });
  return map;
}
