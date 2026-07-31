'use client';

/**
 * The four commands, and the consequences of each stated before you run it.
 *
 * Every button here calls a store COMMAND — never a pointer write. That is what makes the two
 * claims on this page true rather than aspirational: promotion performs preflight and the
 * generation compare-and-swap in one transaction, and rollback appends a new forward
 * transition instead of editing history.
 *
 * A failed command is rendered, never swallowed. A 'conflict' in particular gets the full
 * treatment in <ConflictPanel>, which offers re-read / rebase / abandon and deliberately
 * offers no way to retry against a generation the store has already moved past.
 */

import * as React from 'react';
import { CheckCircle2, Rocket, TriangleAlert, Undo2, Wand2 } from 'lucide-react';
import Link from 'next/link';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { buttonStyles } from '@/components/ui/button-styles';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Select';
import { NAV } from '@/components/shell/nav';
import { SectionCard } from '@/components/shell/SectionCard';
import { bps } from '@/core/ids';
import type {
  BrainVersion,
  Capability,
  Deployment,
  EvalRun,
  OpResult,
  PreflightReport,
} from '@/core/types';
import type { WorkspaceContextValue, WorkspaceSnapshot } from '@/lib/workspace/contract';
import { formatBps, formatRelativeTime } from '@/lib/workspace/format';
import { ConflictPanel } from './ConflictPanel';
import { PreflightChecklist } from './PreflightChecklist';
import { HashChip, WrappingTitle } from './atoms';
import {
  CANARY_OPTIONS,
  candidateVersionId,
  everLiveVersionIds,
  promotionSubjects,
  versionById,
  versionLabel,
  type PromotionSubject,
} from './lib/model';

const PATCHES_HREF = NAV.find((n) => n.label === 'Patches')?.href ?? '/patches';
const TESTS_HREF = NAV.find((n) => n.label === 'Tests')?.href ?? '/tests';

type CommandKind = 'preview' | 'stage' | 'promote' | 'rollback';

interface Feedback {
  kind: CommandKind;
  ok: boolean;
  code: string | null;
  message: string;
  report: PreflightReport | null;
  /** The generation the command was issued against — the value the CAS tested. */
  expectedGeneration: number;
}

/** The failure `detail` is `unknown` by contract, so it is checked before it is rendered. */
function asPreflightReport(detail: unknown): PreflightReport | null {
  if (typeof detail !== 'object' || detail === null) return null;
  const candidate = detail as { ok?: unknown; checks?: unknown };
  if (typeof candidate.ok !== 'boolean' || !Array.isArray(candidate.checks)) return null;
  return detail as PreflightReport;
}

export interface CommandsProps {
  data: WorkspaceSnapshot;
  actions: WorkspaceContextValue['actions'];
  select: WorkspaceContextValue['select'];
  busy: boolean;
  now: number;
  /** Set by the timeline when the operator picks a rollback target from a row. */
  pendingRollback: BrainVersion | null;
  onPendingRollbackChange(version: BrainVersion | null): void;
}

export function Commands({
  data,
  actions,
  select,
  busy,
  now,
  pendingRollback,
  onPendingRollbackChange,
}: CommandsProps) {
  const { deployment, versions, transitions, patches } = data;

  const attachable = React.useMemo(
    () => [...versions].reverse().filter((v) => v.id !== deployment.primaryVersionId),
    [versions, deployment.primaryVersionId]
  );
  const rollbackTargets = React.useMemo(() => {
    const everLive = everLiveVersionIds(deployment, transitions);
    return [...versions]
      .reverse()
      .filter((v) => v.id !== deployment.primaryVersionId && everLive.has(String(v.id)));
  }, [versions, transitions, deployment]);

  const subjects = React.useMemo(
    () => promotionSubjects(patches, versions, (p) => select.latestEvalForPatch(p.id)),
    [patches, versions, select]
  );

  const [candidateChoice, setCandidateChoice] = React.useState<string>('');
  const [canary, setCanary] = React.useState<string>('250');
  const [feedback, setFeedback] = React.useState<Feedback | null>(null);
  const [confirmPromote, setConfirmPromote] = React.useState<PromotionSubject | null>(null);

  // Keep the candidate selection valid as versions appear; never silently point at nothing.
  React.useEffect(() => {
    if (attachable.length === 0) {
      if (candidateChoice !== '') setCandidateChoice('');
      return;
    }
    if (!attachable.some((v) => String(v.id) === candidateChoice)) {
      setCandidateChoice(String(attachable[0].id));
    }
  }, [attachable, candidateChoice]);

  const chosenCandidate = versionById(versions, candidateChoice);

  async function run<T>(
    kind: CommandKind,
    successMessage: string,
    call: () => Promise<OpResult<T>>
  ) {
    const expectedGeneration = deployment.generation;
    const result = await call();
    if (result.ok) {
      setFeedback({
        kind,
        ok: true,
        code: null,
        message: successMessage,
        report: null,
        expectedGeneration,
      });
      return;
    }
    setFeedback({
      kind,
      ok: false,
      code: result.code,
      message: result.message,
      report: asPreflightReport(result.detail),
      expectedGeneration,
    });
  }

  const conflict = feedback && !feedback.ok && feedback.code === 'conflict' ? feedback : null;

  return (
    <div className="flex flex-col gap-4">
      {conflict ? (
        <ConflictPanel
          message={conflict.message}
          expectedGeneration={conflict.expectedGeneration}
          currentGeneration={deployment.generation}
          report={conflict.report}
          onReRead={() => {
            setFeedback(null);
            onPendingRollbackChange(null);
            setConfirmPromote(null);
          }}
          onAbandon={() => {
            setFeedback(null);
            onPendingRollbackChange(null);
            setConfirmPromote(null);
          }}
        />
      ) : feedback ? (
        <Alert
          tone={feedback.ok ? 'ok' : 'danger'}
          title={
            feedback.ok
              ? 'Command applied'
              : `${feedback.kind === 'promote' ? 'Promotion' : 'Command'} refused`
          }
          onDismiss={() => setFeedback(null)}
        >
          <p>{feedback.message}</p>
          {feedback.report ? (
            <PreflightChecklist
              report={feedback.report}
              origin="authoritative"
              className="mt-3"
            />
          ) : null}
        </Alert>
      ) : null}

      <SectionCard
        icon={<Wand2 />}
        title={<WrappingTitle>Attach a candidate</WrappingTitle>}
        description="Preview attaches a candidate without moving the live pointer. Staging additionally records a canary allocation. Neither changes what an existing conversation is answered from."
        provenance="executed"
        provenanceDetail="Runs the store's preview / stage commands against this browser's workspace."
      >
        {attachable.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<Wand2 />}
            title="No candidate exists yet"
            description="A candidate is compiled from a patch. Draft one from a gap cluster, attest the facts it needs, and compile it — then it can be attached here."
            action={
              <Link href={PATCHES_HREF} className={buttonStyles('secondary', 'sm')}>
                Go to patches
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Candidate version"
                options={attachable.map((v) => ({
                  value: String(v.id),
                  label: versionLabel(v),
                }))}
                value={candidateChoice}
                onChange={(e) => setCandidateChoice(e.target.value)}
                selectSize="sm"
              />
              <Select
                label="Canary allocation (staging only)"
                options={[...CANARY_OPTIONS]}
                value={canary}
                onChange={(e) => setCanary(e.target.value)}
                selectSize="sm"
                hint="Basis points, stored on the deployment record. No traffic is routed in this demo."
              />
            </div>

            {chosenCandidate ? (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle">
                <span>Manifest</span>
                <HashChip
                  value={String(chosenCandidate.manifestHash)}
                  chars={12}
                  label="candidate manifest hash"
                />
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <CapabilityButton
                capability="deployment.preview"
                select={select}
                variant="secondary"
                size="sm"
                disabled={busy || !chosenCandidate}
                onClick={() =>
                  chosenCandidate &&
                  run('preview', `Attached ${versionLabel(chosenCandidate)} for preview.`, () =>
                    actions.previewCandidate(chosenCandidate.id)
                  )
                }
              >
                Preview candidate
              </CapabilityButton>
              <CapabilityButton
                capability="deployment.stage"
                select={select}
                variant="secondary"
                size="sm"
                disabled={busy || !chosenCandidate}
                onClick={() =>
                  chosenCandidate &&
                  run(
                    'stage',
                    `Staged ${versionLabel(chosenCandidate)} at ${formatBps(Number(canary))}.`,
                    () =>
                      actions.stageCandidate({
                        versionId: chosenCandidate.id,
                        canaryBps: bps(Number(canary)),
                      })
                  )
                }
              >
                Stage with canary
              </CapabilityButton>
            </div>

            <p className="text-xs leading-relaxed text-ink-subtle">
              Preview and stage both bump the deployment generation, because both are
              compare-and-swapped transitions. They are recorded in the transition log even
              though the live pointer did not move.
            </p>
          </div>
        )}
      </SectionCard>

      <SectionCard
        icon={<Rocket />}
        title={<WrappingTitle>Promote a patch</WrappingTitle>}
        description="Promotion is a compare-and-swap on the deployment generation, so if two people promote at the same moment exactly one succeeds and the other is told the world moved."
        provenance="executed"
        provenanceDetail="Preflight below is the advisory mirror; the store re-runs it inside the promotion transaction."
      >
        {subjects.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<Rocket />}
            title="Nothing is waiting to ship"
            description="A patch becomes promotable once it has a compiled candidate. Facts have to be attested and the candidate compiled before the deployment will look at it."
            action={
              <Link href={PATCHES_HREF} className={buttonStyles('secondary', 'sm')}>
                Go to patches
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col gap-4">
            {subjects.map((subject) => (
              <PromotionRow
                key={String(subject.patch.id)}
                subject={subject}
                deployment={deployment}
                select={select}
                busy={busy}
                now={now}
                onPromote={() => setConfirmPromote(subject)}
              />
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        icon={<Undo2 />}
        title="Roll back"
        description="Rolling back is a NEW forward transition to a prior immutable version, not a rewrite of what happened — the timeline proves it, because nothing is ever deleted."
        provenance="executed"
        provenanceDetail="Runs the store's rollback command, which compare-and-swaps like every other transition."
      >
        {rollbackTargets.length === 0 ? (
          <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
            No earlier version has been live in this workspace yet, so there is nothing to roll
            back to. A rollback target has to be a version that really was the primary pointer —
            not merely one that compiled.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <ul className="flex flex-col gap-2">
              {rollbackTargets.map((version) => (
                <li
                  key={String(version.id)}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-2/60 px-3 py-2.5"
                >
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-[0.8125rem] font-medium text-ink">
                      {versionLabel(version)}
                    </span>
                    <HashChip value={String(version.id)} chars={14} label="version id" />
                  </span>
                  <CapabilityButton
                    capability="deployment.rollback"
                    select={select}
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    leadingIcon={<Undo2 />}
                    onClick={() => onPendingRollbackChange(version)}
                  >
                    Roll back to this
                  </CapabilityButton>
                </li>
              ))}
            </ul>
          </div>
        )}
      </SectionCard>

      <PromoteDialog
        subject={confirmPromote}
        deployment={deployment}
        busy={busy}
        onClose={() => setConfirmPromote(null)}
        onConfirm={async (subject) => {
          setConfirmPromote(null);
          if (!subject.latestRun) return;
          await run(
            'promote',
            `Promoted ${versionLabel(subject.candidate)}. The deployment is now at generation ${deployment.generation + 1}.`,
            () =>
              actions.promote({
                patchId: subject.patch.id,
                evalRunId: subject.latestRun!.id,
              })
          );
        }}
      />

      <RollbackDialog
        target={pendingRollback}
        deployment={deployment}
        versions={versions}
        busy={busy}
        onClose={() => onPendingRollbackChange(null)}
        onConfirm={async (version) => {
          onPendingRollbackChange(null);
          await run(
            'rollback',
            `Rolled forward to ${versionLabel(version)}. A new transition was appended; nothing was deleted.`,
            () => actions.rollbackTo(version.id)
          );
        }}
      />
    </div>
  );
}

// ═══════════════════════════ promotion row ═══════════════════════════

function PromotionRow({
  subject,
  deployment,
  select,
  busy,
  now,
  onPromote,
}: {
  subject: PromotionSubject;
  deployment: Deployment;
  select: WorkspaceContextValue['select'];
  busy: boolean;
  now: number;
  onPromote(): void;
}) {
  const report = select.preflightForPatch(subject.patch.id);
  const run: EvalRun | null = subject.latestRun;
  const attached = candidateVersionId(deployment);
  const isAttached =
    attached !== null && subject.candidate !== null && attached === subject.candidate.id;

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[0.8125rem] font-semibold tracking-tight text-ink">
              {subject.patch.proposedArticle.title}
            </h3>
            {isAttached ? (
              <Badge variant="accent" size="sm" dot>
                Attached
              </Badge>
            ) : null}
            <Badge variant="outline" size="sm" className="tabular">
              revision {subject.patch.revision}
            </Badge>
          </div>
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-ink-subtle">Candidate</span>
            <span className="text-xs text-ink-muted">{versionLabel(subject.candidate)}</span>
            {subject.candidate ? (
              <HashChip
                value={String(subject.candidate.manifestHash)}
                chars={12}
                label="candidate manifest hash"
              />
            ) : null}
          </span>
        </div>
        <CapabilityButton
          capability="deployment.promote"
          select={select}
          variant="primary"
          size="sm"
          leadingIcon={<Rocket />}
          disabled={busy || run === null || report === null || !report.ok}
          onClick={onPromote}
        >
          Promote
        </CapabilityButton>
      </div>

      {run ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
          <span className="tabular">
            Latest run: {run.summary.candidatePassCount}/{run.summary.totalScenarios} scenarios pass
            on the candidate
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatRelativeTime(String(run.createdAt), now)}</span>
          {run.summary.regressedScenarioIds.length > 0 ? (
            <Badge variant="danger" size="sm" dot>
              {run.summary.regressedScenarioIds.length} regression
              {run.summary.regressedScenarioIds.length === 1 ? '' : 's'}
            </Badge>
          ) : (
            <Badge variant="ok" size="sm" dot>
              No regressions
            </Badge>
          )}
        </p>
      ) : (
        <p className="flex flex-wrap items-center gap-2 text-xs text-warn-ink">
          <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
          <span>
            No evaluation has been recorded for this patch. Promotion names an exact run, so there
            is nothing to promote against yet.
          </span>
          <Link href={TESTS_HREF} className={buttonStyles('ghost', 'sm')}>
            Open tests
          </Link>
        </p>
      )}

      {report ? (
        <details className="group min-w-0">
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded text-xs font-medium text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <span className="inline-flex items-center gap-1.5">
              {report.ok ? (
                <CheckCircle2 aria-hidden="true" className="size-3.5 text-ok" />
              ) : (
                <TriangleAlert aria-hidden="true" className="size-3.5 text-danger" />
              )}
              {report.ok
                ? 'All advisory preflight checks pass'
                : `Advisory preflight blocks this: ${report.checks.filter((c) => !c.passed).length} check(s) failing`}
            </span>
            <span className="text-ink-subtle group-open:hidden">Show the full checklist</span>
            <span className="hidden text-ink-subtle group-open:inline">Hide</span>
          </summary>
          <div className="pt-3">
            <PreflightChecklist report={report} origin="advisory" />
          </div>
        </details>
      ) : null}
    </li>
  );
}

// ═══════════════════════════ confirmations ═══════════════════════════

function PromoteDialog({
  subject,
  deployment,
  busy,
  onClose,
  onConfirm,
}: {
  subject: PromotionSubject | null;
  deployment: Deployment;
  busy: boolean;
  onClose(): void;
  onConfirm(subject: PromotionSubject): void;
}) {
  if (!subject) return null;
  return (
    <Dialog
      open
      onClose={onClose}
      title="Promote this candidate to live?"
      description="Read what this does before you confirm. Everything below is what the store will write."
      size="lg"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            leadingIcon={<Rocket />}
            onClick={() => onConfirm(subject)}
          >
            Promote
          </Button>
        </>
      }
    >
      <ConsequenceList
        items={[
          <>
            The primary pointer moves to{' '}
            <strong className="font-semibold text-ink">{versionLabel(subject.candidate)}</strong>.
            The version that is live now is not modified, deleted or relabelled.
          </>,
          <>
            The deployment generation goes from{' '}
            <span className="tabular font-semibold text-ink">{deployment.generation}</span> to{' '}
            <span className="tabular font-semibold text-ink">{deployment.generation + 1}</span> by
            compare-and-swap. If someone else promotes in the same instant, exactly one of the two
            wins and the other is told the world moved.
          </>,
          <>
            A transition row is appended naming this patch and the exact evaluation run that
            authorised it. That log is the record of what shipped.
          </>,
          <>
            Conversations pin their version when they start, so this affects{' '}
            <strong className="font-semibold text-ink">new conversations only</strong>. Nothing
            already in flight changes mid-sentence.
          </>,
          <>
            Preflight runs again inside the transaction. A fact revoked between now and the swap
            blocks the promotion regardless of what the advisory checklist showed.
          </>,
        ]}
      />
    </Dialog>
  );
}

function RollbackDialog({
  target,
  deployment,
  versions,
  busy,
  onClose,
  onConfirm,
}: {
  target: BrainVersion | null;
  deployment: Deployment;
  versions: readonly BrainVersion[];
  busy: boolean;
  onClose(): void;
  onConfirm(version: BrainVersion): void;
}) {
  if (!target) return null;
  const current = versionById(versions, deployment.primaryVersionId);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Roll back to ${versionLabel(target)}?`}
      description="A rollback changes what shoppers are answered from. Here is exactly what happens."
      size="lg"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={busy}
            leadingIcon={<Undo2 />}
            onClick={() => onConfirm(target)}
          >
            Roll back to {versionLabel(target)}
          </Button>
        </>
      }
    >
      <ConsequenceList
        items={[
          <>
            The primary pointer moves from{' '}
            <strong className="font-semibold text-ink">{versionLabel(current)}</strong> to{' '}
            <strong className="font-semibold text-ink">{versionLabel(target)}</strong>. Every new
            conversation is answered from the older brain, including any question the newer one
            was compiled to answer.
          </>,
          <>
            This is a <strong className="font-semibold text-ink">new forward transition</strong>,
            not an undo. Nothing is deleted, nothing is rewritten, and{' '}
            {versionLabel(current)} stays in the timeline exactly as it is.
          </>,
          <>
            The generation goes from{' '}
            <span className="tabular font-semibold text-ink">{deployment.generation}</span> to{' '}
            <span className="tabular font-semibold text-ink">{deployment.generation + 1}</span>,
            and the posture returns to stable — any attached candidate is detached.
          </>,
          <>
            Conversations already open keep the version they pinned at the start, so this affects
            new conversations only.
          </>,
        ]}
      />
    </Dialog>
  );
}

function ConsequenceList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="tabular mt-px w-4 shrink-0 text-right text-xs font-semibold text-ink-subtle">
            {i + 1}
          </span>
          <span className="min-w-0 text-[0.8125rem] leading-relaxed text-ink-muted">{item}</span>
        </li>
      ))}
    </ul>
  );
}

// ═══════════════════════════ capability courtesy ═══════════════════════════

/**
 * `can()` is a UI courtesy — the store is the authority — so a missing capability disables the
 * control and SAYS WHY rather than hiding it. A button that vanishes teaches nobody anything.
 */
function CapabilityButton({
  capability,
  select,
  children,
  disabled,
  ...props
}: {
  capability: Capability;
  select: WorkspaceContextValue['select'];
} & React.ComponentProps<typeof Button>) {
  const allowed = select.can(capability);
  return (
    <Button
      {...props}
      disabled={disabled || !allowed}
      title={
        allowed
          ? undefined
          : `Your role does not carry the '${capability}' capability. The store enforces this too.`
      }
    >
      {children}
    </Button>
  );
}
