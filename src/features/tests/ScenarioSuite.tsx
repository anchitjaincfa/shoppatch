'use client';

import * as React from 'react';
import { Lock, MessageSquare, Search, ShieldCheck } from 'lucide-react';
import { describeAssertion } from '@/core/evals/assert';
import type { EvalSuite, EvalSuiteVersion, Scenario } from '@/core/types';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { KeyValueList } from '@/components/shell/KeyValueList';
import { SectionCard } from '@/components/shell/SectionCard';
import { HashChip, formatTime } from './atoms';
import { behavioursForScenario, BEHAVIOUR_BY_ID } from './behaviours';
import {
  assertionValues,
  originDetail,
  originLabel,
  plainAssertion,
  plainScope,
  shortScope,
} from './plain-language';

export interface ScenarioSuiteProps {
  suite: EvalSuite | null;
  suiteVersion: EvalSuiteVersion | null;
  /** Every version of this suite, newest last — the proof that suites are versioned, not edited. */
  allVersions: EvalSuiteVersion[];
  onSelectVersion(id: string): void;
}

export function ScenarioSuite({
  suite,
  suiteVersion,
  allVersions,
  onSelectVersion,
}: ScenarioSuiteProps) {
  const [query, setQuery] = React.useState('');

  if (!suite || !suiteVersion) {
    return (
      <EmptyState
        icon={<ShieldCheck />}
        title="No suite in this workspace"
        description="A regression suite is created with the workspace. If you are seeing this, the workspace seed did not complete."
      />
    );
  }

  const needle = query.trim().toLowerCase();
  const scenarios = needle
    ? suiteVersion.scenarios.filter(
        (s) =>
          s.name.toLowerCase().includes(needle) ||
          s.shopperUtterances.some((u) => u.toLowerCase().includes(needle)) ||
          s.assertions.some((a) => describeAssertion(a).toLowerCase().includes(needle))
      )
    : suiteVersion.scenarios;

  const isCurrent = suiteVersion.id === suite.currentVersionId;

  return (
    <div className="flex flex-col gap-5">
      <SectionCard
        icon={<Lock />}
        title="The suite is an immutable version, not a mutable list"
        description="Why the word “frozen” is accurate here."
        provenance="scenario"
        provenanceDetail="Scenario snapshots seeded with the workspace."
        actions={
          allVersions.length > 1 ? (
            <Select
              aria-label="Suite version"
              selectSize="sm"
              value={String(suiteVersion.id)}
              onChange={(e) => onSelectVersion(e.target.value)}
              options={allVersions
                .slice()
                .reverse()
                .map((v) => ({
                  value: String(v.id),
                  label: `Revision ${v.revision}${v.id === suite.currentVersionId ? ' (current)' : ''}`,
                }))}
            />
          ) : null
        }
      >
        <p className="max-w-3xl text-[0.8125rem] leading-relaxed text-ink-muted">
          An <span className="font-medium text-ink">EvalSuiteVersion</span> contains full copies of
          its scenarios — the utterances and the assertions, not references to rows that could be
          edited afterwards. Publishing a change writes a <em>new</em> version and moves the
          suite&apos;s pointer; the old version and every run recorded against it stay exactly as
          they were. That is what makes an eval result from six months ago still mean something:
          the run names a suite version, and that version cannot have changed since.
        </p>
        <div className="mt-4">
          <KeyValueList
            layout="grid"
            density="compact"
            items={[
              { id: 'suite', label: 'Suite', value: suite.name },
              {
                id: 'rev',
                label: 'Version',
                value: (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="tabular">Revision {suiteVersion.revision}</span>
                    {isCurrent ? (
                      <Badge variant="accent" size="sm">
                        Current
                      </Badge>
                    ) : (
                      <Badge variant="outline" size="sm">
                        Superseded — kept for the runs that cite it
                      </Badge>
                    )}
                  </span>
                ),
              },
              {
                id: 'id',
                label: 'Version id',
                value: <HashChip value={String(suiteVersion.id)} chars={28} label="suite version id" />,
              },
              {
                id: 'hash',
                label: 'Content hash',
                value: <HashChip value={String(suiteVersion.contentHash)} chars={20} label="suite content hash" />,
                hint: 'Covers the scenario snapshots and the revision — exactly what defines the frozen suite.',
              },
              {
                id: 'count',
                label: 'Scenarios',
                value: <span className="tabular">{suiteVersion.scenarios.length}</span>,
              },
              {
                id: 'created',
                label: 'Frozen at',
                value: <span className="tabular">{formatTime(String(suiteVersion.createdAt))}</span>,
              },
            ]}
          />
        </div>
      </SectionCard>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold tracking-tight text-ink">
            Scenarios
            <span className="tabular ml-2 font-normal text-ink-subtle">
              {scenarios.length} of {suiteVersion.scenarios.length}
            </span>
          </h2>
          <Input
            inputSize="sm"
            aria-label="Filter scenarios"
            placeholder="Filter by name, utterance or assertion"
            leadingIcon={<Search />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            containerClassName="w-full max-w-xs"
          />
        </div>

        {scenarios.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<Search />}
            title="Nothing matches that filter"
            description="Clear the filter to see the whole frozen suite."
          />
        ) : (
          <ol className="flex flex-col gap-4">
            {scenarios.map((scenario, i) => (
              <li key={String(scenario.id)}>
                <ScenarioCard scenario={scenario} index={suiteVersion.scenarios.indexOf(scenario) + 1} ordinal={i} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function ScenarioCard({ scenario, index }: { scenario: Scenario; index: number; ordinal: number }) {
  const behaviours = behavioursForScenario(scenario);

  return (
    <SectionCard
      headingLevel="h3"
      title={
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="tabular shrink-0 text-ink-subtle">{String(index).padStart(2, '0')}</span>
          <span className="truncate">{scenario.name}</span>
        </span>
      }
      actions={
        <Badge variant={scenario.origin === 'from_gap' ? 'accent' : 'outline'} size="sm" title={originDetail(scenario.origin)}>
          {originLabel(scenario.origin)}
        </Badge>
      }
      flush
    >
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 px-5 py-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <p className="flex items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
              <MessageSquare aria-hidden="true" className="size-3.5" />
              What the shopper says
            </p>
            <ol className="flex flex-col gap-1.5">
              {scenario.shopperUtterances.map((utterance, i) => (
                <li key={i} className="flex gap-2">
                  <span className="tabular mt-0.5 shrink-0 text-[0.6875rem] text-ink-subtle">
                    {i}
                  </span>
                  <span className="min-w-0 rounded-lg rounded-tl-sm border border-line bg-surface-2 px-2.5 py-1.5 text-[0.8125rem] leading-relaxed text-ink">
                    {utterance}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <dl className="flex flex-col gap-1 text-xs text-ink-subtle">
            {scenario.playbookId ? (
              <div className="flex flex-wrap gap-1.5">
                <dt>Playbook</dt>
                <dd className="font-mono text-[0.6875rem] text-ink-muted">{String(scenario.playbookId)}</dd>
              </div>
            ) : null}
            {Object.keys(scenario.initialSlots).length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                <dt>Starting answers</dt>
                <dd className="font-mono text-[0.6875rem] text-ink-muted">
                  {Object.entries(scenario.initialSlots)
                    .map(([k, v]) => `${k}=${v}`)
                    .join(', ')}
                </dd>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              <dt>Scenario id</dt>
              <dd className="font-mono text-[0.6875rem] text-ink-muted">{String(scenario.id)}</dd>
            </div>
          </dl>

          {behaviours.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {behaviours.map((id) => (
                <Badge key={id} variant="neutral" size="sm">
                  {BEHAVIOUR_BY_ID.get(id)?.title}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            What must be true ({scenario.assertions.length})
          </p>
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {scenario.assertions.map((scoped, i) => {
              const values = assertionValues(scoped.assertion);
              return (
                <li key={i} className="flex min-w-0 flex-col gap-1.5 px-3 py-2.5">
                  <p className="text-[0.8125rem] leading-relaxed text-ink">
                    <span className="font-medium">{plainScope(scoped.scope)}</span>
                    <span className="text-ink-muted">, it {plainAssertion(scoped.assertion)}.</span>
                  </p>
                  {values && values.length > 4 ? (
                    <details className="text-xs text-ink-subtle">
                      <summary className="cursor-pointer select-none rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                        All {values.length} values
                      </summary>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {values.map((v) => (
                          <code
                            key={v}
                            className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink-muted"
                          >
                            {v}
                          </code>
                        ))}
                      </div>
                    </details>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <code
                      className={cn(
                        'min-w-0 break-all rounded border border-line bg-surface-2 px-1.5 py-0.5',
                        'font-mono text-[0.6875rem] leading-4 text-ink-subtle'
                      )}
                    >
                      {describeAssertion(scoped)}
                    </code>
                    <span className="text-[0.6875rem] text-ink-subtle">
                      scope: {shortScope(scoped.scope)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </SectionCard>
  );
}
