'use client';

/**
 * Six counts, and nothing that is not a count.
 *
 * Everything here is arithmetic performed by `core/gaps/metrics.ts` over decisions the runtime
 * actually recorded in this browser. There is no revenue figure, no "estimated recovered
 * sales" and no confidence percentage on this screen — ShopPatch sees no orders, no carts and
 * no basket values, and the clustering is a deterministic lexical grouping with no probability
 * model behind it. Those numbers are absent because they would have to be invented.
 *
 * The gap rate is the one tile allowed to be empty: `metrics.gapRate` is null when there are
 * no bot runs, and printing "0%" for an empty corpus would be a false claim of health rather
 * than a missing number.
 */

import * as React from 'react';
import { Boxes, FlaskConical, Layers, MessagesSquare, Percent, ShieldQuestion } from 'lucide-react';
import { StatTile } from '@/components/ui/StatTile';
import { ProvenanceBadge } from '@/components/shell/ProvenanceBadge';
import { formatCount, formatPercent } from '@/lib/workspace/format';
import type { OverviewModel } from './lib/view-model';

const COUNTED_HERE =
  'Counted in this browser from decisions the runtime executed over the scenario corpus.';

export function StatBand({ model }: { model: OverviewModel }) {
  const { metrics, conversations, suite, suiteVersion } = model;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <StatTile
        icon={<MessagesSquare />}
        label="Conversations"
        value={formatCount(conversations.total)}
        aside={<ProvenanceBadge tier="executed" iconOnly detail={COUNTED_HERE} />}
        hint={
          conversations.live > 0
            ? `${formatCount(conversations.seeded)} from the scenario corpus · ${formatCount(conversations.live)} you opened in the playground`
            : `All ${formatCount(conversations.seeded)} from the labelled scenario corpus.`
        }
      />

      <StatTile
        icon={<Layers />}
        label="Bot turns"
        value={formatCount(metrics.totalBotRuns)}
        aside={<ProvenanceBadge tier="executed" iconOnly detail={COUNTED_HERE} />}
        hint="Every decision the deterministic runtime recorded, each one with a full trace."
      />

      <StatTile
        icon={<ShieldQuestion />}
        label="Coverage gaps"
        value={formatCount(metrics.totalGaps)}
        aside={<ProvenanceBadge tier="executed" iconOnly detail={COUNTED_HERE} />}
        hint="Turns where the bot abstained instead of guessing. A gap is a decision, not a label someone applied afterwards."
      />

      <StatTile
        icon={<Percent />}
        label="Gap rate"
        value={formatPercent(metrics.gapRate)}
        aside={<ProvenanceBadge tier="executed" iconOnly detail={COUNTED_HERE} />}
        hint={
          metrics.gapRate === null
            ? 'Not computable: there are no bot turns to divide by, and 0 ÷ 0 is not a 0% gap rate.'
            : 'Coverage gaps ÷ bot turns. Not a conversion figure — no order data is connected.'
        }
      />

      <StatTile
        icon={<Boxes />}
        label="Open gap clusters"
        value={formatCount(model.openClusterCount)}
        unit={model.clusterCount > 0 ? `of ${formatCount(model.clusterCount)}` : undefined}
        aside={<ProvenanceBadge tier="executed" iconOnly detail={COUNTED_HERE} />}
        hint={
          model.latestAnalysis
            ? 'From the newest analysis run. Membership is frozen when a run is written, so re-clustering never rewrites what a patch already cited.'
            : 'No analysis has been run yet, so there is nothing to cluster.'
        }
      />

      <StatTile
        icon={<FlaskConical />}
        label="Scenarios passing"
        value={suite ? formatCount(suite.passed) : '—'}
        unit={
          suite
            ? `of ${formatCount(suite.total)}`
            : suiteVersion
              ? `of ${formatCount(suiteVersion.scenarios.length)}`
              : undefined
        }
        aside={
          <ProvenanceBadge
            tier={suite ? 'executed' : 'scenario'}
            iconOnly
            detail={
              suite
                ? 'Replay of the frozen suite against the version that is live now.'
                : 'The suite is published but has not been run against the live version yet.'
            }
          />
        }
        hint={
          suite
            ? `From the newest recorded run of the frozen suite against the live version${suite.side === 'candidate' ? ', on the candidate side' : ''}.`
            : 'No evaluation has judged the live version yet. Shown as absent rather than as zero.'
        }
      />
    </div>
  );
}
