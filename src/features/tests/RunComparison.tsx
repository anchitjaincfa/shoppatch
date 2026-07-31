'use client';

import * as React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Ban,
  Quote,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { buildEvalDiff, type ScenarioDiff } from '@/core/evals/diff';
import type { BrainVersion, EvalRun, EvalSuiteVersion } from '@/core/types';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/Table';
import { KeyValueList } from '@/components/shell/KeyValueList';
import { SectionCard } from '@/components/shell/SectionCard';
import { ChangeBadge, HashChip, PassPill, RenderedText, formatTime } from './atoms';
import { plainAct, plainOutcome, plainReasonCode, plainScope, plainAssertion } from './plain-language';
import { engineRows, labelSnapshot } from './view-model';
import { describeAssertion } from '@/core/evals/assert';

export interface RunComparisonProps {
  run: EvalRun;
  suiteVersion: EvalSuiteVersion | null;
  versions: BrainVersion[];
}

export function RunComparison({ run, suiteVersion, versions }: RunComparisonProps) {
  const diff = React.useMemo(
    () => buildEvalDiff(run, suiteVersion?.scenarios ?? []),
    [run, suiteVersion]
  );
  const [openScenario, setOpenScenario] = React.useState<string | null>(null);

  const base = labelSnapshot(run.base, versions);
  const candidate = labelSnapshot(run.candidate, versions);
  const selected = diff.scenarios.find((s) => String(s.scenarioId) === openScenario) ?? null;

  return (
    <div className="flex flex-col gap-5">
      <GateStatement diff={diff} />

      <SectionCard
        icon={<ArrowRight />}
        title="What was compared"
        provenance="executed"
        provenanceDetail="Both sides were run in this browser against pinned immutable snapshots."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SideCard heading="Live version (base)" label={base.label} hash={base.manifestHash} overlay={base.overlayGeneration} />
          <SideCard
            heading="Candidate"
            label={candidate.label}
            hash={candidate.manifestHash}
            overlay={candidate.overlayGeneration}
            absent={run.candidate === null}
          />
        </div>
        <div className="mt-4">
          <KeyValueList
            layout="grid"
            density="compact"
            items={[
              {
                id: 'suite',
                label: 'Suite version',
                value: (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="tabular">
                      {suiteVersion ? `Revision ${suiteVersion.revision}` : String(run.suiteVersionId)}
                    </span>
                    <HashChip value={String(run.suiteContentHash)} chars={16} label="suite content hash" />
                  </span>
                ),
                hint: 'Both sides ran the identical frozen scenarios. A run names its suite version, so the comparison stays meaningful after the suite moves on.',
              },
              {
                id: 'engine',
                label: 'Engine versions',
                value: (
                  <span className="flex flex-wrap gap-1.5">
                    {engineRows(run.engine).map((r) => (
                      <code
                        key={r.label}
                        title={r.label}
                        className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.6875rem] text-ink-muted"
                      >
                        {r.value}
                      </code>
                    ))}
                  </span>
                ),
                hint: 'A change to retrieval, rendering, slot extraction or guardrails can move output with an unchanged brain hash, so every run records them.',
              },
              {
                id: 'run',
                label: 'Run id',
                value: <HashChip value={String(run.id)} chars={28} label="eval run id" />,
              },
              {
                id: 'summaryHash',
                label: 'Summary hash',
                value: <HashChip value={String(run.summaryHash)} chars={20} label="summary hash" />,
                hint: 'An approval signs this, so an approval cannot be reused against a different run.',
              },
              {
                id: 'at',
                label: 'Run at',
                value: <span className="tabular">{formatTime(String(run.createdAt))}</span>,
              },
            ]}
          />
        </div>
      </SectionCard>

      <ScoreRow diff={diff} />

      <SectionCard
        icon={<ShieldCheck />}
        title="Every scenario, both sides"
        description="Select a scenario to read the actual replies each version produced and the evidence behind every assertion."
        provenance="executed"
        flush
      >
        <TableScroll className="rounded-none border-0 border-t border-line">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell className="min-w-[18rem]">Scenario</TableHeaderCell>
                <TableHeaderCell>Live version</TableHeaderCell>
                <TableHeaderCell>Candidate</TableHeaderCell>
                <TableHeaderCell>Classification</TableHeaderCell>
                <TableHeaderCell numeric>Assertions</TableHeaderCell>
                <TableHeaderCell><span className="sr-only">Open</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {diff.scenarios.map((s) => {
                const failing = s.assertions.filter((a) =>
                  diff.hasCandidate ? a.candidate?.passed === false : a.base?.passed === false
                ).length;
                return (
                  <TableRow
                    key={String(s.scenarioId)}
                    interactive
                    tabIndex={0}
                    role="button"
                    aria-label={`Open ${s.name}`}
                    onClick={() => setOpenScenario(String(s.scenarioId))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpenScenario(String(s.scenarioId));
                      }
                    }}
                    className={cn(s.change === 'regressed' && 'bg-danger-soft/60')}
                  >
                    <TableCell>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="font-medium text-ink">{s.name}</span>
                        <span className="font-mono text-[0.6875rem] text-ink-subtle">
                          {String(s.scenarioId)}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell nowrap>
                      <PassPill passed={s.basePassed} />
                    </TableCell>
                    <TableCell nowrap>
                      <PassPill passed={s.candidatePassed} />
                    </TableCell>
                    <TableCell nowrap>
                      <ChangeBadge change={s.change} />
                    </TableCell>
                    <TableCell numeric nowrap>
                      <span className={cn(failing > 0 && 'text-danger-ink')}>
                        {s.assertions.length - failing}/{s.assertions.length}
                      </span>
                    </TableCell>
                    <TableCell nowrap className="text-ink-subtle">
                      <ChevronRight aria-hidden="true" className="size-4" />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableScroll>
      </SectionCard>

      <Drawer
        open={selected !== null}
        onClose={() => setOpenScenario(null)}
        width="xl"
        title={selected?.name ?? ''}
        description={selected ? `Scenario ${String(selected.scenarioId)}` : undefined}
        headerAside={selected ? <ChangeBadge change={selected.change} size="md" /> : null}
      >
        {selected ? <ScenarioDetail scenario={selected} hasCandidate={diff.hasCandidate} /> : null}
      </Drawer>
    </div>
  );
}

// ═══════════════════════════ the gate ═══════════════════════════

/**
 * The blocking statement. A regression is not a warning and is deliberately not styled as one:
 * warning tone invites a judgement call, and there is no judgement call available here. The
 * store refuses the promotion inside the same transaction as the compare-and-swap, so there is
 * nothing in the product — no flag, no role, no override — that can promote past this.
 */
function GateStatement({ diff }: { diff: ReturnType<typeof buildEvalDiff> }) {
  const regressed = diff.scenarios.filter((s) => s.change === 'regressed');

  if (!diff.hasCandidate) {
    return (
      <div className="flex gap-3 rounded-xl border border-line bg-surface-2 px-5 py-4">
        <Quote aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-subtle" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-semibold text-ink">Baseline run — no candidate</p>
          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            This run recorded how the live version behaves on the frozen suite. There is nothing to
            promote from it; a promotion needs a run with a candidate on the other side.
          </p>
        </div>
      </div>
    );
  }

  if (regressed.length === 0) {
    return (
      <div
        role="status"
        className="flex gap-3 rounded-xl border border-ok-line bg-ok-soft px-5 py-4"
      >
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ok" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-semibold text-ink">
            No regressions. This run does not block promotion.
          </p>
          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            Every scenario that passed on the live version still passes on the candidate.
            {diff.summary.fixedScenarioIds.length > 0 ? (
              <>
                {' '}
                <span className="tabular font-medium text-ink">
                  {diff.summary.fixedScenarioIds.length}
                </span>{' '}
                previously-failing scenario
                {diff.summary.fixedScenarioIds.length === 1 ? '' : 's'} now pass
                {diff.summary.fixedScenarioIds.length === 1 ? 'es' : ''}.
              </>
            ) : null}{' '}
            Promotion still has to clear the deployment preflight, which is checked again inside
            the transaction that swaps the version.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="overflow-hidden rounded-xl border-2 border-danger bg-danger-soft"
    >
      <div className="flex gap-3 px-5 py-4">
        <Ban aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-danger" />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-base font-semibold tracking-tight text-ink">
            Promotion is refused.{' '}
            <span className="tabular">{regressed.length}</span> scenario
            {regressed.length === 1 ? '' : 's'} regressed.
          </p>
          <p className="max-w-3xl text-[0.8125rem] leading-relaxed text-ink-muted">
            A regression means the candidate breaks behaviour the live version gets right. The
            store refuses the promotion in the same transaction that would have swapped the
            version, so this is not a recommendation and not a warning —{' '}
            <span className="font-semibold text-ink">there is no override</span>. Not a role, not a
            flag, not a force option. Fix the candidate, or abandon it.
          </p>
        </div>
      </div>
      <ul className="divide-y divide-danger-line border-t border-danger-line">
        {regressed.map((s) => (
          <li key={String(s.scenarioId)} className="flex flex-col gap-1.5 px-5 py-3">
            <p className="text-[0.8125rem] font-medium text-ink">{s.name}</p>
            <ul className="flex flex-col gap-1">
              {s.changedAssertions
                .filter((a) => a.change === 'regressed')
                .map((a) => (
                  <li key={a.index} className="text-xs leading-relaxed text-ink-muted">
                    <span className="text-ink">{plainAssertion(a.assertion.assertion)}</span>
                    {a.candidate ? (
                      <>
                        {' '}
                        — was <span className="text-ink">{a.candidate.evidence.expected}</span>, got{' '}
                        <span className="text-ink">{a.candidate.evidence.actual}</span>
                      </>
                    ) : null}
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScoreRow({ diff }: { diff: ReturnType<typeof buildEvalDiff> }) {
  const s = diff.summary;
  const cells: { label: string; value: string; hint: string; tone?: 'ok' | 'danger' | 'warn' }[] = [
    {
      label: 'Scenarios in suite',
      value: String(s.totalScenarios),
      hint: 'Every scenario ran on both sides.',
    },
    {
      label: 'Passing — live version',
      value: `${s.basePassCount}/${s.totalScenarios}`,
      hint: 'How the version serving shoppers behaves today.',
    },
    {
      label: 'Passing — candidate',
      value: diff.hasCandidate ? `${s.candidatePassCount}/${s.totalScenarios}` : '—',
      hint: diff.hasCandidate ? 'How the proposed version behaves.' : 'No candidate in this run.',
    },
    {
      label: 'Fixed',
      value: String(s.fixedScenarioIds.length),
      hint: 'Failed before, passes now.',
      tone: s.fixedScenarioIds.length > 0 ? 'ok' : undefined,
    },
    {
      label: 'Regressed',
      value: String(s.regressedScenarioIds.length),
      hint: 'Passed before, fails now. Blocks promotion.',
      tone: s.regressedScenarioIds.length > 0 ? 'danger' : undefined,
    },
    {
      label: 'Still failing',
      value: String(s.unchangedFailScenarioIds.length),
      hint: 'Failed on both sides. Not caused by this candidate.',
      tone: s.unchangedFailScenarioIds.length > 0 ? 'warn' : undefined,
    },
  ];

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {cells.map((c) => (
          <div
            key={c.label}
            className={cn(
              'flex min-w-0 flex-col gap-1 rounded-xl border bg-surface p-3.5 shadow-xs',
              c.tone === 'danger' && 'border-danger-line bg-danger-soft',
              c.tone === 'ok' && 'border-ok-line bg-ok-soft',
              c.tone === 'warn' && 'border-warn-line bg-warn-soft',
              !c.tone && 'border-line'
            )}
          >
            <span className="truncate text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              {c.label}
            </span>
            <span className="tabular text-xl font-semibold tracking-tight text-ink">{c.value}</span>
            <span className="text-[0.6875rem] leading-relaxed text-ink-subtle">{c.hint}</span>
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-xs leading-relaxed text-ink-subtle">
        Counts, not confidence. A suite of {diff.summary.totalScenarios} scenarios cannot support a
        confidence percentage, so ShopPatch does not print one — the number of scenarios that pass
        is the whole claim.
      </p>
    </div>
  );
}

function SideCard({
  heading,
  label,
  hash,
  overlay,
  absent,
}: {
  heading: string;
  label: string;
  hash: string;
  overlay: number | null;
  absent?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface-2 p-3.5">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
        {heading}
      </p>
      {absent ? (
        <p className="text-[0.8125rem] text-ink-subtle">
          No candidate — this run recorded the live version only.
        </p>
      ) : (
        <>
          <p className="truncate text-sm font-medium text-ink">{label}</p>
          <div className="flex flex-wrap items-center gap-2">
            <HashChip value={hash} chars={16} label="manifest hash" />
            {overlay !== null ? (
              <span className="tabular text-[0.6875rem] text-ink-subtle">
                revocation generation {overlay}
              </span>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

// ═══════════════════════════ scenario detail ═══════════════════════════

function ScenarioDetail({
  scenario,
  hasCandidate,
}: {
  scenario: ScenarioDiff;
  hasCandidate: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-subtle">Live version</span>
        <PassPill passed={scenario.basePassed} />
        <ArrowRight aria-hidden="true" className="size-3.5 text-ink-subtle" />
        <span className="text-xs text-ink-subtle">Candidate</span>
        <PassPill passed={scenario.candidatePassed} />
        <Badge variant="outline" size="sm" className="ml-auto">
          origin: {scenario.origin}
        </Badge>
      </div>

      {scenario.change === 'regressed' ? (
        <div role="alert" className="rounded-lg border-2 border-danger bg-danger-soft px-4 py-3">
          <p className="text-sm font-semibold text-ink">This scenario blocks promotion.</p>
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-muted">
            It passes on the version serving shoppers and fails on the candidate. Promotion is
            refused while this is true, and there is no override.
          </p>
        </div>
      ) : null}

      <section className="flex flex-col gap-3">
        <h3 className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
          The conversation, turn by turn
        </h3>
        {scenario.turns.map((turn) => (
          <div key={turn.turnIndex} className="flex flex-col gap-2">
            <div className="flex gap-2">
              <span className="tabular mt-1 shrink-0 text-[0.6875rem] text-ink-subtle">
                turn {turn.turnIndex}
              </span>
              <p className="min-w-0 rounded-lg rounded-tl-sm border border-line bg-surface-2 px-3 py-2 text-[0.8125rem] leading-relaxed text-ink">
                {turn.utterance || <span className="italic text-ink-subtle">(no utterance)</span>}
              </p>
            </div>
            <div
              className={cn(
                'grid grid-cols-1 gap-3',
                hasCandidate && 'lg:grid-cols-2'
              )}
            >
              <TurnPane heading="Live version replied" view={turn.base} />
              {hasCandidate ? (
                <TurnPane
                  heading="Candidate replied"
                  view={turn.candidate}
                  changed={turn.textChanged || turn.outcomeChanged || turn.actsChanged}
                />
              ) : null}
            </div>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
          Assertions ({scenario.assertions.length})
        </h3>
        <ul className="flex flex-col gap-3">
          {scenario.assertions.map((a) => (
            <li
              key={a.index}
              className={cn(
                'flex flex-col gap-2 rounded-lg border px-3.5 py-3',
                a.change === 'regressed'
                  ? 'border-danger-line bg-danger-soft'
                  : a.change === 'fixed'
                    ? 'border-ok-line bg-ok-soft'
                    : 'border-line bg-surface'
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 flex-1 text-[0.8125rem] leading-relaxed text-ink">
                  <span className="font-medium">{plainScope(a.assertion.scope)}</span>
                  <span className="text-ink-muted">
                    , it {plainAssertion(a.assertion.assertion)}.
                  </span>
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                  <PassPill passed={a.base?.passed ?? null} />
                  {hasCandidate ? (
                    <>
                      <ArrowRight aria-hidden="true" className="size-3 text-ink-subtle" />
                      <PassPill passed={a.candidate?.passed ?? null} />
                    </>
                  ) : null}
                </div>
              </div>
              <code className="block break-all rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.6875rem] leading-4 text-ink-subtle">
                {describeAssertion(a.assertion)}
              </code>
              <div className={cn('grid grid-cols-1 gap-3', hasCandidate && 'sm:grid-cols-2')}>
                <EvidencePane heading="Live version" result={a.base} />
                {hasCandidate ? <EvidencePane heading="Candidate" result={a.candidate} /> : null}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function TurnPane({
  heading,
  view,
  changed,
}: {
  heading: string;
  view: ScenarioDiff['turns'][number]['base'];
  changed?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg border p-3',
        changed ? 'border-accent-line bg-accent-soft/40' : 'border-line bg-surface'
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
          {heading}
        </p>
        {changed ? (
          <Badge variant="accent" size="sm" icon={<Sparkles />}>
            Changed
          </Badge>
        ) : null}
      </div>
      <RenderedText text={view?.renderedText ?? null} />
      {view ? (
        <dl className="flex flex-col gap-1 border-t border-line pt-2 text-[0.6875rem] text-ink-subtle">
          <div className="flex flex-wrap gap-1.5">
            <dt className="font-medium">Decision</dt>
            <dd className="text-ink-muted">{plainOutcome(view.outcome)}</dd>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <dt className="font-medium">Because</dt>
            <dd className="text-ink-muted">
              {plainReasonCode(view.reasonCode)}{' '}
              <code className="font-mono">({view.reasonCode})</code>
            </dd>
          </div>
          {view.acts.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              <dt className="font-medium">It did</dt>
              <dd className="text-ink-muted">{view.acts.map(plainAct).join('; ')}</dd>
            </div>
          ) : null}
          {view.citations.length > 0 ? (
            <div className="flex flex-wrap items-baseline gap-1.5">
              <dt className="font-medium">Cited</dt>
              <dd className="flex flex-wrap gap-1">
                {view.citations.map((c, i) => (
                  <code
                    key={`${String(c.factId)}-${i}`}
                    className="rounded border border-line bg-surface-2 px-1 py-px font-mono text-[0.625rem] text-ink-muted"
                  >
                    {String(c.key)} r{c.revision}
                  </code>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}

function EvidencePane({
  heading,
  result,
}: {
  heading: string;
  result: ScenarioDiff['assertions'][number]['base'];
}) {
  if (!result) {
    return (
      <div className="rounded-md border border-dashed border-line-strong px-2.5 py-2 text-[0.6875rem] text-ink-subtle">
        {heading}: not run.
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-md border border-line bg-surface-2 px-2.5 py-2">
      <div className="flex items-center gap-2">
        <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
          {heading}
        </span>
        <PassPill passed={result.passed} />
      </div>
      <dl className="flex flex-col gap-0.5 text-[0.6875rem] leading-relaxed">
        <div className="flex gap-1.5">
          <dt className="shrink-0 text-ink-subtle">Expected</dt>
          <dd className="min-w-0 break-words text-ink-muted">{result.evidence.expected}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="shrink-0 text-ink-subtle">Actual</dt>
          <dd className="min-w-0 break-words text-ink-muted">{result.evidence.actual}</dd>
        </div>
        {result.evidence.turnIndex !== null ? (
          <div className="flex gap-1.5">
            <dt className="shrink-0 text-ink-subtle">Turn</dt>
            <dd className="tabular text-ink-muted">{result.evidence.turnIndex}</dd>
          </div>
        ) : null}
        {result.evidence.citations.length > 0 ? (
          <div className="flex gap-1.5">
            <dt className="shrink-0 text-ink-subtle">Citations</dt>
            <dd className="min-w-0 break-words font-mono text-ink-muted">
              {result.evidence.citations
                .map((c) => `${String(c.key)} r${c.revision}`)
                .join(', ')}
            </dd>
          </div>
        ) : null}
        {result.evidence.segmentIds.length > 0 ? (
          <div className="flex gap-1.5">
            <dt className="shrink-0 text-ink-subtle">Segments</dt>
            <dd className="min-w-0 break-all font-mono text-ink-muted">
              {result.evidence.segmentIds.map(String).join(', ')}
            </dd>
          </div>
        ) : null}
        <div className="flex gap-1.5">
          <dt className="shrink-0 text-ink-subtle">Detail</dt>
          <dd className="min-w-0 break-words text-ink-muted">{result.detail}</dd>
        </div>
      </dl>
    </div>
  );
}

export function NoRuns() {
  return (
    <EmptyState
      icon={<ShieldCheck />}
      title="No evaluation runs yet"
      description="A run is created when a patch is evaluated. It compares the live version against the candidate over the frozen suite, and its result is what the promotion gate reads."
      footnote="Nothing can be promoted before a run exists — the deployment preflight requires one."
    />
  );
}
