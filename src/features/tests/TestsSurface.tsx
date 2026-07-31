'use client';

import * as React from 'react';
import { Ban, FlaskConical, History, Layers, ListChecks, ShieldCheck } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { SkeletonRegion, SkeletonText } from '@/components/ui/Skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { WorkspaceProvider, useWorkspace } from '@/lib/workspace/provider';
import type { WorkspaceContextValue } from '@/lib/workspace/contract';
import type { EvalRun, EvalSuiteVersion } from '@/core/types';
import { RunComparison, NoRuns } from './RunComparison';
import { RunHistory } from './RunHistory';
import { SalesReadiness } from './SalesReadiness';
import { ScenarioSuite } from './ScenarioSuite';
import { formatTime } from './atoms';
import { runsNewestFirst, suiteVersionForRun } from './view-model';

const EYEBROW = (
  <>
    <FlaskConical aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />
    Workspace
  </>
);

/**
 * Mounts the provider only if nothing above already has, so this surface works whichever way
 * the route tree ends up composed. `useWorkspace` throws outside a provider by design;
 * catching that is how we ask "is one already here?". Provider presence is structural, so
 * the branch is constant for the lifetime of the tree and the hook order never changes.
 */
function useOptionalWorkspace(): WorkspaceContextValue | null {
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useWorkspace();
  } catch {
    return null;
  }
}

export function TestsSurface() {
  const existing = useOptionalWorkspace();
  if (existing) return <TestsWorkspace />;
  return (
    <WorkspaceProvider>
      <TestsWorkspace />
    </WorkspaceProvider>
  );
}

type TabKey = 'suite' | 'results' | 'readiness' | 'history';

function TestsWorkspace() {
  const { status, data } = useWorkspace();
  const [tab, setTab] = React.useState<TabKey>('results');
  const [runId, setRunId] = React.useState<string | null>(null);
  const [suiteVersionId, setSuiteVersionId] = React.useState<string | null>(null);

  if (status.phase !== 'ready' || !data) {
    return (
      <>
        <PageHeader
          eyebrow={EYEBROW}
          title="Tests"
          description="The regression gate every candidate has to clear before it can reach a shopper."
        />
        {status.phase === 'error' ? (
          <Alert tone="danger" title="The workspace could not be opened">
            <p>{status.message}</p>
          </Alert>
        ) : (
          <SkeletonRegion
            label={status.phase === 'seeding' ? status.detail : 'Opening the workspace…'}
            className="flex flex-col gap-4"
          >
            <SkeletonText lines={2} />
            <SkeletonText lines={6} />
          </SkeletonRegion>
        )}
      </>
    );
  }

  const suite = data.suites[0] ?? null;
  const versionsOfSuite = suite
    ? data.suiteVersions.filter((v) => v.suiteId === suite.id)
    : data.suiteVersions;
  const shownSuiteVersion: EvalSuiteVersion | null =
    (suiteVersionId ? versionsOfSuite.find((v) => String(v.id) === suiteVersionId) : null) ??
    (suite ? (versionsOfSuite.find((v) => v.id === suite.currentVersionId) ?? null) : null) ??
    (versionsOfSuite[versionsOfSuite.length - 1] ?? null);

  const ordered = runsNewestFirst(data.evalRuns);
  const newest = ordered[0] ?? null;
  const selectedRun: EvalRun | null =
    (runId ? (ordered.find((r) => String(r.id) === runId) ?? null) : null) ?? newest;

  const scenarioCount = shownSuiteVersion?.scenarios.length ?? 0;
  const regressions = selectedRun ? selectedRun.summary.regressedScenarioIds.length : 0;

  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Tests"
        description="The regression gate every candidate has to clear before it can reach a shopper."
        provenance="executed"
        provenanceDetail="Runs executed in this browser against pinned immutable snapshots."
        meta={
          <>
            <Badge variant="outline">{scenarioCount} scenarios in the frozen suite</Badge>
            <Badge variant="outline">{data.evalRuns.length} runs recorded</Badge>
            {selectedRun ? (
              <Badge variant={regressions > 0 ? 'danger' : 'ok'}>
                {regressions > 0
                  ? `${regressions} regression${regressions === 1 ? '' : 's'} in the newest run`
                  : 'newest run: no regressions'}
              </Badge>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <TheGate />

        {regressions > 0 && selectedRun ? (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-xl border-2 border-danger bg-danger-soft px-4 py-3.5 sm:px-5"
          >
            <p className="flex items-start gap-2.5 text-sm font-semibold text-ink">
              <Ban aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-danger" />
              Promotion is refused for this candidate. {regressions} scenario
              {regressions === 1 ? '' : 's'} regressed.
            </p>
            <p className="max-w-3xl pl-[1.9rem] text-[0.8125rem] leading-relaxed text-ink-muted">
              The store refuses the promotion inside the same transaction that would have swapped
              the version. <span className="font-semibold text-ink">There is no override</span> —
              not a role, not a flag, not a force option.
            </p>
            {tab !== 'results' ? (
              <p className="pl-[1.9rem]">
                <Button size="sm" variant="secondary" onClick={() => setTab('results')}>
                  See exactly what broke
                </Button>
              </p>
            ) : null}
          </div>
        ) : null}

        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
          <TabsList aria-label="Tests views">
            <TabsTrigger value="results" icon={<ListChecks />}>
              Run results
            </TabsTrigger>
            <TabsTrigger value="suite" icon={<ShieldCheck />} count={scenarioCount}>
              Scenario suite
            </TabsTrigger>
            <TabsTrigger value="readiness" icon={<Layers />}>
              Sales readiness
            </TabsTrigger>
            <TabsTrigger value="history" icon={<History />} count={data.evalRuns.length}>
              Run history
            </TabsTrigger>
          </TabsList>

          <TabsContent value="results">
            {selectedRun ? (
              <div className="flex flex-col gap-4">
                {ordered.length > 1 ? (
                  <div className="flex flex-wrap items-end gap-3">
                    <Select
                      label="Which run?"
                      selectSize="sm"
                      value={String(selectedRun.id)}
                      onChange={(e) => setRunId(e.target.value)}
                      containerClassName="min-w-0 max-w-full sm:w-[28rem]"
                      options={ordered.map((r) => ({
                        value: String(r.id),
                        label: `${formatTime(r.createdAt)} — ${
                          r.summary.regressedScenarioIds.length > 0
                            ? `${r.summary.regressedScenarioIds.length} regressed`
                            : 'no regressions'
                        }`,
                      }))}
                      hint="Runs are insert-only. Selecting an older one shows exactly what it recorded."
                    />
                  </div>
                ) : null}
                <RunComparison
                  run={selectedRun}
                  suiteVersion={suiteVersionForRun(selectedRun, data.suiteVersions)}
                  versions={data.versions}
                />
              </div>
            ) : (
              <NoRuns />
            )}
          </TabsContent>

          <TabsContent value="suite">
            <ScenarioSuite
              suite={suite}
              suiteVersion={shownSuiteVersion}
              allVersions={versionsOfSuite}
              onSelectVersion={setSuiteVersionId}
            />
          </TabsContent>

          <TabsContent value="readiness">
            <SalesReadiness suiteVersion={shownSuiteVersion} run={selectedRun} />
          </TabsContent>

          <TabsContent value="history">
            <RunHistory
              runs={data.evalRuns}
              versions={data.versions}
              suiteVersions={data.suiteVersions}
              selectedRunId={selectedRun ? String(selectedRun.id) : null}
              onSelectRun={(id) => {
                setRunId(id);
                setTab('results');
              }}
            />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}

/**
 * The claim, stated once at the top and true as written: the promotion command performs the
 * regression check inside the transaction that swaps the version, so there is no path around
 * it. Written as a plain statement of how the system works — a claim this strong should not
 * need an exclamation mark.
 */
function TheGate() {
  return (
    <section
      aria-labelledby="gate-heading"
      className="overflow-hidden rounded-xl border border-accent-line bg-accent-soft/50"
    >
      <div className="flex flex-col gap-2.5 px-4 py-3.5 sm:px-5">
        <h2
          id="gate-heading"
          className="flex items-center gap-2 text-[0.8125rem] font-semibold text-ink"
        >
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-accent" />
          Nothing reaches a customer without passing this suite, and there is no override.
        </h2>
        <p className="max-w-3xl text-[0.8125rem] leading-relaxed text-ink-muted">
          Every candidate is replayed against the frozen suite twice — once as the version that
          is live today, once as the version being proposed — and compared scenario by scenario.
          If anything that passed on the live version fails on the candidate, promotion is
          refused. That refusal happens inside the promotion transaction itself, so it cannot be
          skipped by a role, a flag or a retry.
        </p>
        <p className="max-w-3xl text-xs leading-relaxed text-ink-subtle">
          There are no confidence percentages on this screen. A suite of this size does not
          support one, and a number invented to look reassuring would undermine everything else
          here. What you get instead is the raw text both versions produced, and the exact
          assertion that judged it.
        </p>
      </div>
    </section>
  );
}
