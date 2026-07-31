'use client';

/**
 * Coverage gaps per UTC day.
 *
 * ── Two provenance tiers, and the difference matters ─────────────────────────
 * The COMPUTATION is executed: `dailySeries` buckets real `GapEvent.createdAt` timestamps
 * from decisions this browser recorded, and days with no gaps are explicit zeros rather than
 * gaps in the line. The CORPUS is scenario: those decisions were produced by replaying a
 * labelled synthetic conversation set, not by observing production traffic. Both badges are
 * on this card on purpose — showing only "Executed" would let the shape of this chart read as
 * observed shopper behaviour, which it is not.
 *
 * UTC buckets, matching `core/gaps/metrics.ts`: a "day" that depends on the viewer's time zone
 * makes two people reading the same chart disagree about the numbers.
 */

import * as React from 'react';
import { TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProvenanceBadge } from '@/components/shell/ProvenanceBadge';
import { SectionCard } from '@/components/shell/SectionCard';
import type { GapMetrics } from '@/core/gaps';
import { countLabel, formatDayLabel } from '@/lib/workspace/format';
import { WrappingTitle } from '@/features/deployments/atoms';
import { summariseTrend } from './lib/view-model';

export function GapTrend({ metrics }: { metrics: GapMetrics }) {
  const summary = summariseTrend(metrics);
  const data = React.useMemo(
    () => metrics.daily.map((d) => ({ ...d, label: formatDayLabel(d.date) })),
    [metrics.daily]
  );

  return (
    <SectionCard
      icon={<TrendingUp />}
      title={<WrappingTitle>Coverage gaps per day</WrappingTitle>}
      description="Bucketed by UTC calendar day from the timestamp on each recorded gap. Days with no gaps are zeros, not missing points."
      provenance="executed"
      provenanceDetail="The arithmetic runs in your browser over real GapEvent timestamps."
    >
      {data.length === 0 ? (
        <EmptyState
          size="sm"
          icon={<TrendingUp />}
          title="No gaps recorded yet"
          description="A trend needs recorded decisions to count. There is nothing to plot, and a placeholder curve here would be a drawing rather than a measurement."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {/* Both tiers, side by side, in the body rather than the header slot — they are the
              point of this card and must never be squeezed out at a narrow width. */}
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge
              tier="executed"
              detail="The bucketing arithmetic runs in your browser over real GapEvent timestamps."
            />
            <span aria-hidden="true" className="text-xs text-ink-subtle">
              computation
            </span>
            <ProvenanceBadge
              tier="scenario"
              detail="The corpus being counted is a labelled synthetic conversation set. This is not observed production traffic."
            />
            <span aria-hidden="true" className="text-xs text-ink-subtle">
              corpus
            </span>
          </div>

          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            <span className="tabular font-medium text-ink">{countLabel(summary.total, 'gap')}</span>{' '}
            over <span className="tabular font-medium text-ink">{summary.days}</span> days
            {summary.first && summary.last ? (
              <>
                , from {formatDayLabel(summary.first)} to {formatDayLabel(summary.last)}
              </>
            ) : null}
            {summary.busiest ? (
              <>
                . Busiest day: {formatDayLabel(summary.busiest.date)} with{' '}
                <span className="tabular font-medium text-ink">
                  {countLabel(summary.busiest.count, 'gap')}
                </span>
                .
              </>
            ) : (
              '.'
            )}
          </p>

          <div
            role="img"
            aria-label={`Bar chart of coverage gaps per day. ${summary.total} gaps across ${summary.days} days${
              summary.busiest
                ? `, peaking at ${summary.busiest.count} on ${formatDayLabel(summary.busiest.date)}`
                : ''
            }. The figures are stated in the sentence above this chart.`}
            className="h-[220px] w-full min-w-0"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={{ stroke: 'var(--line)' }}
                  tick={{ fill: 'var(--ink-subtle)', fontSize: 11 }}
                  minTickGap={20}
                  interval="preserveStartEnd"
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  tick={{ fill: 'var(--ink-subtle)', fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--surface-3)', opacity: 0.5 }}
                  content={<TrendTooltip />}
                />
                <Bar
                  dataKey="count"
                  fill="var(--accent)"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={26}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <p className="text-xs leading-relaxed text-ink-subtle">
            No forecast line and no projection. One month of a seeded corpus forecasts nothing,
            and a trend line drawn through it would imply otherwise.
          </p>
        </div>
      )}
    </SectionCard>
  );
}

interface TooltipPayloadEntry {
  payload?: { date?: string; count?: number };
}

function TrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point || point.date === undefined || point.count === undefined) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 shadow-md">
      <p className="tabular text-xs font-medium text-ink">{formatDayLabel(point.date)}</p>
      <p className="tabular text-xs text-ink-muted">{countLabel(point.count, 'gap')}</p>
      <p className="mt-0.5 font-mono text-[0.625rem] text-ink-subtle">{point.date} UTC</p>
    </div>
  );
}
