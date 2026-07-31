'use client';

import * as React from 'react';
import { Info, Layers } from 'lucide-react';
import type { EvalRun, EvalSuiteVersion, Scenario, ScenarioId } from '@/core/types';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { SectionCard } from '@/components/shell/SectionCard';
import { PassPill } from './atoms';
import { groundedScenarioCount, groupByBehaviour, ungroupedScenarios } from './behaviours';

export interface SalesReadinessProps {
  suiteVersion: EvalSuiteVersion | null;
  /** Optional — when present, each scenario shows how it did on the newest run's candidate side. */
  run: EvalRun | null;
}

export function SalesReadiness({ suiteVersion, run }: SalesReadinessProps) {
  if (!suiteVersion) {
    return (
      <EmptyState
        icon={<Layers />}
        title="No suite to group"
        description="Sales-readiness grouping reads the frozen suite version. There isn't one in this workspace yet."
      />
    );
  }

  const groups = groupByBehaviour(suiteVersion.scenarios);
  const orphans = ungroupedScenarios(suiteVersion.scenarios);
  const grounded = groundedScenarioCount(suiteVersion.scenarios);

  /** Verdicts from the newest run, preferring the candidate side when there is one. */
  const verdicts = new Map<ScenarioId, boolean>();
  if (run) {
    const preferred = run.candidate ? 'candidate' : 'base';
    for (const r of run.results) {
      if (r.variant === preferred) verdicts.set(r.scenarioId, r.passed);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Boundary />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {groups.map(({ behaviour, scenarios }) => {
          const judged = scenarios.filter((s) => verdicts.has(s.id));
          const passing = judged.filter((s) => verdicts.get(s.id) === true).length;
          return (
            <SectionCard
              key={behaviour.id}
              headingLevel="h3"
              title={behaviour.title}
              description={behaviour.question}
              provenance="scenario"
              provenanceDetail="Merchant-defined scenarios, grouped by the assertions they carry."
              actions={
                judged.length > 0 ? (
                  <Badge
                    variant={passing === judged.length ? 'ok' : 'danger'}
                    size="md"
                    className="tabular"
                  >
                    {passing}/{judged.length} passing
                  </Badge>
                ) : (
                  <Badge variant="outline" size="md" className="tabular">
                    {scenarios.length} scenario{scenarios.length === 1 ? '' : 's'}
                  </Badge>
                )
              }
              flush
            >
              <p className="border-b border-line px-5 py-3 text-[0.8125rem] leading-relaxed text-ink-muted">
                {behaviour.detail}
              </p>
              {scenarios.length === 0 ? (
                <p className="px-5 py-4 text-[0.8125rem] text-ink-subtle">
                  No scenario in this suite version verifies this behaviour.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {scenarios.map((s) => (
                    <ScenarioRow key={String(s.id)} scenario={s} passed={verdicts.get(s.id) ?? null} judged={verdicts.size > 0} />
                  ))}
                </ul>
              )}
            </SectionCard>
          );
        })}
      </div>

      <SectionCard
        icon={<Info />}
        title="How this grouping is derived"
        provenance="executed"
        provenanceDetail="Computed from the assertions in the frozen scenario snapshots."
      >
        <ul className="flex list-disc flex-col gap-2 pl-4 text-[0.8125rem] leading-relaxed text-ink-muted marker:text-ink-subtle">
          <li>
            Membership is read from each scenario&apos;s assertions, not from a hand-kept list — a
            scenario added later from a real shopper gap lands in the right group automatically.
          </li>
          <li>
            A scenario can verify more than one behaviour and is listed under each, so the group
            counts add up to more than{' '}
            <span className="tabular text-ink">{suiteVersion.scenarios.length}</span>. They are not
            a partition.
          </li>
          <li>
            <span className="tabular text-ink">{grounded}</span> of{' '}
            <span className="tabular text-ink">{suiteVersion.scenarios.length}</span> scenarios also
            carry the structural grounding check — every policy sentence traced to an approved fact
            with a resolvable citation. It is not shown as its own group because it applies to
            everything.
          </li>
          {orphans.length > 0 ? (
            <li>
              <span className="tabular text-ink">{orphans.length}</span> scenario
              {orphans.length === 1 ? '' : 's'} carr{orphans.length === 1 ? 'ies' : 'y'} only the
              grounding check and therefore appear{orphans.length === 1 ? 's' : ''} in no group:{' '}
              {orphans.map((o) => o.name).join('; ')}.
            </li>
          ) : null}
        </ul>
      </SectionCard>
    </div>
  );
}

function ScenarioRow({
  scenario,
  passed,
  judged,
}: {
  scenario: Scenario;
  passed: boolean | null;
  judged: boolean;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2.5">
      <span className="min-w-0 flex-1 text-[0.8125rem] leading-snug text-ink">{scenario.name}</span>
      {scenario.origin === 'from_gap' ? (
        <Badge variant="accent" size="sm">
          From a real gap
        </Badge>
      ) : null}
      {judged ? <PassPill passed={passed} /> : null}
    </li>
  );
}

/**
 * The scope boundary. Written as a statement of what this product measures, because it is —
 * behaviour verification is the thing being sold, and pretending it is a revenue instrument
 * would make every other number on these screens suspect.
 */
function Boundary() {
  return (
    <div className={cn('rounded-xl border border-line bg-surface-2 px-5 py-4')}>
      <h2 className="text-sm font-semibold tracking-tight text-ink">
        What this screen measures — and what it does not
      </h2>
      <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ok-ink">
            ShopPatch verifies
          </p>
          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            Behaviour on scenarios you define: that the bot asks your qualifying questions before it
            recommends, offers alternatives that were genuinely in stock at the moment it decided,
            answers policy questions only from facts you approved and cited, refuses to invent a
            discount, and escalates when it should. Every verdict is a deterministic check over the
            recorded decision, reproducible byte for byte.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            ShopPatch does not measure
          </p>
          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            Conversion, revenue or lift. There is no order data connected and no holdout group, so
            no causal claim about sales is available — and none is made anywhere in this product. A
            scenario passing means the bot behaved as your team specified. Whether that behaviour
            sells more is a question this suite is not built to answer.
          </p>
        </div>
      </div>
    </div>
  );
}
