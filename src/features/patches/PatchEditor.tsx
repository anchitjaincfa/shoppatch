'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Eye,
  FlaskConical,
  GitCommitHorizontal,
  History,
  Package,
  PenLine,
  ShieldCheck,
  MessagesSquare,
} from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useMediaQuery } from '@/components/ui/use-media-query';
import { SectionCard } from '@/components/shell/SectionCard';
import { cn } from '@/lib/cn';
import type {
  ApprovedCopy,
  ArticleTemplate,
  AuthoritativeProvenance,
  Bot,
  BrainVersion,
  EvalRun,
  FactKey,
  FactValue,
  GapCluster,
  GapEvent,
  Patch,
  PatchApproval,
  PolicyTask,
  PreflightReport,
  ProvenanceSource,
} from '@/core/types';
import { ApprovalDialog } from './ApprovalDialog';
import { EvidencePane } from './EvidencePane';
import { FactAuthorizationRow } from './FactAuthorizationRow';
import { LivePreview } from './LivePreview';
import { PreflightChecklist } from './PreflightChecklist';
import { TemplateRationale } from './TemplateRationale';
import {
  acceptedTypesForKey,
  approvalSigningCurrentState,
  evalSignsRevision,
  shortDateTime,
  slotsForFactKey,
  stagesFor,
  staleWorkFor,
  truncateId,
  unknownFactKeys,
} from './model';

export interface PatchEditorCapabilities {
  attest: boolean;
  compile: boolean;
  evaluate: boolean;
  approve: boolean;
}

export interface PatchEditorProps {
  patch: Patch;
  cluster: GapCluster | null;
  gaps: GapEvent[];
  bot: Bot;
  baseVersion: BrainVersion | null;
  candidate: BrainVersion | null;
  templates: readonly ArticleTemplate[];
  template: ArticleTemplate | null;
  copy: readonly ApprovedCopy[];
  sources: readonly ProvenanceSource[];
  tasks: PolicyTask[];
  evalRun: EvalRun | null;
  approvals: PatchApproval[];
  preflight: PreflightReport | null;
  actorId: string;
  busy: boolean;
  can: PatchEditorCapabilities;
  onProvide: (
    key: FactKey,
    value: FactValue,
    provenance: AuthoritativeProvenance
  ) => Promise<boolean>;
  onUnknown: (key: FactKey) => Promise<boolean>;
  onCompile: () => Promise<boolean>;
  onRunEval: () => Promise<boolean>;
  onApprove: (comment: string) => Promise<boolean>;
  onBack: () => void;
}

/**
 * THE SPLIT-PANE EDITOR. The split is the product.
 *
 * Left: what shoppers asked — read-only evidence of DEMAND. Right: what the business
 * authorizes — structured inputs that start empty. They share no state, and there is no
 * callback, prop or helper by which the left could populate the right. Below `lg` the
 * evidence collapses into a disclosure that sits ABOVE the form, so the reading order is
 * preserved without the form ever inheriting a value from it.
 *
 * Everything downstream is derived, never read off `Patch.status`: `runEval` and
 * `approvePatch` intentionally write nothing back to the patch (a status write would bump
 * the revision and orphan the candidate it was describing), so "evaluated" is
 * `evalSignsRevision` and "approved" is `approvalSigningCurrentState`.
 */
export function PatchEditor(props: PatchEditorProps) {
  const {
    patch,
    cluster,
    gaps,
    bot,
    baseVersion,
    candidate,
    templates,
    template,
    copy,
    sources,
    tasks,
    evalRun,
    approvals,
    preflight,
    actorId,
    busy,
    can,
    onProvide,
    onUnknown,
    onCompile,
    onRunEval,
    onApprove,
    onBack,
  } = props;

  const wide = useMediaQuery('(min-width: 1024px)');
  const [approving, setApproving] = React.useState(false);
  const [pending, setPending] = React.useState<'compile' | 'eval' | null>(null);

  const unknown = unknownFactKeys(patch);
  const evaluated = evalSignsRevision(patch, evalRun);
  const approval = approvalSigningCurrentState(patch, candidate, evalRun, approvals);
  const stale = staleWorkFor(patch, candidate, evalRun, approvals);
  const stages = stagesFor(patch, evalRun, approval !== null);
  const regressions = evalRun ? evalRun.summary.regressedScenarioIds.length : 0;
  const taskByKey = new Map(tasks.map((t) => [String(t.factKey), t]));

  async function run(kind: 'compile' | 'eval') {
    setPending(kind);
    await (kind === 'compile' ? onCompile() : onRunEval());
    setPending(null);
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* ── identity ─────────────────────────────────────────────────────── */}
      <Card className="flex min-w-0 flex-col gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={<ArrowLeft />}
              onClick={onBack}
              className="-ml-2 self-start"
            >
              All clusters
            </Button>
            <h2 className="min-w-0 break-words text-base font-semibold tracking-tight text-ink">
              {patch.proposedArticle.title}
            </h2>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-subtle">
              <span className="font-mono">{truncateId(String(patch.id), 18)}</span>
              <span>drafted {shortDateTime(patch.createdAt)}</span>
              {cluster ? <span>from cluster “{cluster.label}”</span> : null}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {/* "Awaiting facts" is neutral on purpose. It is a state the product is happy to
                sit in — amber here would read as an error the merchant has to clear, and the
                only way to clear it faster is to invent a policy. */}
            <Badge
              variant={approval ? 'ok' : evaluated ? 'accent' : 'neutral'}
              size="md"
            >
              {approval
                ? 'Approved'
                : evaluated
                  ? regressions > 0
                    ? 'Tests blocked'
                    : 'Tested'
                  : candidate
                    ? 'Compiled'
                    : unknown.length > 0
                      ? 'Awaiting facts'
                      : 'Ready to compile'}
            </Badge>
            <Badge variant="outline" size="md" icon={<GitCommitHorizontal />} className="tabular">
              revision {patch.revision}
            </Badge>
          </div>
        </div>

        <p className="max-w-3xl text-xs leading-relaxed text-ink-subtle">
          The badge above is derived, not stored. Running tests and approving deliberately write
          nothing back to the patch — a status write would move the revision and orphan the very
          candidate it was describing — so this screen recomputes the state from the eval run and
          the approval every time you look at it.
        </p>
      </Card>

      <StageRail stages={stages} />

      {stale.staleEval || stale.staleApprovals.length > 0 || stale.candidateStale ? (
        <Alert tone="warn" title={`Editing moved this patch to revision ${patch.revision}`}>
          <ul className="ml-4 list-disc space-y-0.5">
            {stale.candidateStale ? (
              <li>
                The compiled candidate came from an earlier revision, so it no longer describes
                this patch. Compile again.
              </li>
            ) : null}
            {stale.staleEval ? (
              <li>
                The last test run evaluated revision {stale.staleEval.patchRevision ?? '—'}. Its
                result says nothing about what you have now.
              </li>
            ) : null}
            {stale.staleApprovals.length > 0 ? (
              <li>
                {stale.staleApprovals.length} earlier approval
                {stale.staleApprovals.length === 1 ? '' : 's'} no longer sign this content.
              </li>
            ) : null}
          </ul>
          <p className="mt-1.5 text-xs">
            This is real, not bookkeeping: the promotion check compares the candidate&rsquo;s
            recorded patch revision and the approval&rsquo;s signature against the patch as it is
            now. Putting an old value back does not undo it — the revision has already moved.
          </p>
        </Alert>
      ) : null}

      {/* ── why this template ────────────────────────────────────────────── */}
      <SectionCard
        icon={<Package />}
        title="The reviewed template this patch will use"
        description="Selected by an explicit score, not by judgement. Every input to that score is listed."
        provenance="executed"
        provenanceDetail="Scored in this browser from the cluster and the base version's templates."
      >
        <TemplateRationale
          patch={patch}
          cluster={cluster}
          templates={templates}
          template={template}
        />
      </SectionCard>

      {/* ── THE SPLIT ────────────────────────────────────────────────────── */}
      <section aria-labelledby="split-heading" className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id="split-heading" className="text-sm font-semibold tracking-tight text-ink">
            Evidence on the left, authority on the right
          </h2>
          <p className="text-xs text-ink-subtle">
            Two panels, one direction of travel. Nothing crosses right to left, and nothing
            crosses left to right either.
          </p>
        </div>

        <Card className="min-w-0 overflow-hidden p-0">
          <div className="grid min-w-0 grid-cols-1 divide-y divide-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            {/* Below lg this is a closed disclosure ABOVE the form. It is still read-only,
                and still incapable of writing anything into the panel underneath it. */}
            <details
              open={wide}
              className="group min-w-0 [&[open]>summary_.chev]:rotate-180 lg:[&>summary]:hidden"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 bg-surface-2/50 px-4 py-3 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:px-5">
                <span className="flex min-w-0 items-center gap-2">
                  <MessagesSquare aria-hidden="true" className="size-4 shrink-0 text-ink-subtle" />
                  What shoppers asked
                  <Badge variant="outline">{patch.evidence.length}</Badge>
                </span>
                <ChevronDown aria-hidden="true" className="chev size-4 shrink-0 text-ink-subtle transition-transform" />
              </summary>
              <EvidencePane patch={patch} cluster={cluster} gaps={gaps} />
            </details>

            <AuthorizationPane
              patch={patch}
              template={template}
              sources={sources}
              actorId={actorId}
              busy={busy}
              canAttest={can.attest}
              taskByKey={taskByKey}
              onProvide={onProvide}
              onUnknown={onUnknown}
            />
          </div>
        </Card>
      </section>

      {/* ── live preview ─────────────────────────────────────────────────── */}
      <SectionCard
        icon={<Eye />}
        title="What the bot would say"
        description="Composed the way the trusted renderer composes it — reviewed copy plus your authorized values."
        provenance="executed"
        provenanceDetail="Composed in this browser from the patch as it stands."
      >
        <LivePreview template={template} copy={copy} patch={patch} />
      </SectionCard>

      {/* ── ship rail ────────────────────────────────────────────────────── */}
      <SectionCard
        icon={<ShieldCheck />}
        title="Compile, test, approve"
        description="Three separate acts. Each one refuses rather than doing something partial."
        provenance="executed"
      >
        <div className="flex flex-col gap-4">
          <Step
            n={1}
            title="Compile a candidate version"
            done={candidate !== null && !stale.candidateStale}
            blocked={unknown.length > 0}
            blockedReason={
              unknown.length > 0
                ? `${unknown.length} fact${unknown.length === 1 ? ' is' : 's are'} unknown, so compiling stays blocked. That is the intended outcome of that decision, not an error to clear — the bot keeps abstaining, and nothing here will pressure you past it.`
                : null
            }
            action={
              <Button
                variant={candidate && !stale.candidateStale ? 'secondary' : 'primary'}
                leadingIcon={<Package />}
                loading={pending === 'compile'}
                disabled={busy || unknown.length > 0 || !can.compile}
                onClick={() => run('compile')}
              >
                {candidate ? 'Compile again' : 'Compile candidate'}
              </Button>
            }
          >
            <p>
              Materializes each authorized fact as a new immutable revision and builds a
              self-contained version. If any required fact is unresolvable, revoked, or its
              embedded snapshot does not hash to the stored fact,{' '}
              <strong className="font-medium text-ink">no version is produced at all</strong> — the
              compiler returns the list of reasons and writes nothing. There is no partial
              candidate to accidentally ship.
            </p>
            {candidate ? (
              <p className="mt-1.5 font-mono text-[0.6875rem] text-ink-subtle">
                {candidate.label} · manifest {truncateId(String(candidate.manifestHash), 14)} ·
                compiled from patch revision {candidate.compiledFromPatch?.patchRevision ?? '—'}
              </p>
            ) : null}
          </Step>

          <Step
            n={2}
            title="Run the frozen regression suite"
            done={evaluated && regressions === 0}
            blocked={candidate === null}
            blockedReason={candidate === null ? 'Compile a candidate first — there is nothing to test against.' : null}
            action={
              <Button
                variant={evaluated && regressions === 0 ? 'secondary' : 'primary'}
                leadingIcon={<FlaskConical />}
                loading={pending === 'eval'}
                disabled={busy || candidate === null || !can.evaluate}
                onClick={() => run('eval')}
              >
                {evalRun ? 'Run tests again' : 'Run tests'}
              </Button>
            }
          >
            <p>
              Replays every scenario in the frozen suite against the live version and the
              candidate, and compares them scenario by scenario.
            </p>
            {evalRun ? <EvalSummaryStrip run={evalRun} matchesRevision={evaluated} /> : null}
          </Step>

          <Step
            n={3}
            title="Approve the exact content"
            done={approval !== null}
            blocked={!evaluated || regressions > 0}
            blockedReason={
              regressions > 0
                ? 'A scenario regressed. Approval and promotion are both refused, and there is no override.'
                : !evaluated
                  ? 'No test run signs this revision yet.'
                  : null
            }
            action={
              <Button
                variant={approval ? 'secondary' : 'primary'}
                leadingIcon={<PenLine />}
                disabled={busy || !evaluated || regressions > 0 || !can.approve || evalRun === null}
                onClick={() => setApproving(true)}
              >
                {approval ? 'Approve again' : 'Review and approve'}
              </Button>
            }
          >
            <p>
              Approval records a signature over the patch revision, the behaviour hash, the
              candidate manifest hash and the eval summary hash. It signs this content — not this
              patch — so any later edit invalidates it.
            </p>
            {approval ? (
              <p className="mt-1.5 text-[0.8125rem] text-ink-muted">
                Signed by {String(approval.actor)} on {shortDateTime(approval.createdAt)} —{' '}
                <span className="text-ink">“{approval.comment}”</span>
              </p>
            ) : null}
          </Step>

          {regressions > 0 && evalRun ? (
            <div
              role="alert"
              className="overflow-hidden rounded-xl border-2 border-danger bg-danger-soft px-4 py-3.5"
            >
              <p className="flex items-start gap-2.5 text-sm font-semibold text-ink">
                <Ban aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-danger" />
                Promotion is refused. {regressions} scenario{regressions === 1 ? '' : 's'}{' '}
                regressed.
              </p>
              <p className="mt-1.5 max-w-3xl pl-[1.9rem] text-[0.8125rem] leading-relaxed text-ink-muted">
                A regression means the candidate breaks behaviour the live version gets right. The
                store refuses the promotion inside the same transaction that would have swapped
                the version, so this is not advice —{' '}
                <span className="font-semibold text-ink">there is no override</span>. Not a role,
                not a flag, not a force option. Fix the patch and run the suite again, or abandon
                it.
              </p>
              <p className="mt-2 pl-[1.9rem]">
                <Link
                  href="/tests"
                  className="inline-flex items-center gap-1 rounded text-[0.8125rem] font-medium text-accent underline underline-offset-2 hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  See what broke, side by side, on Tests
                </Link>
              </p>
            </div>
          ) : null}
        </div>
      </SectionCard>

      {/* ── preflight ────────────────────────────────────────────────────── */}
      <SectionCard
        icon={<History />}
        title="Deployment preflight"
        description="What the store will check when somebody tries to promote this."
        provenance="executed"
        provenanceDetail="Previewed from the snapshot in this browser; the store checks again inside the transaction."
      >
        <PreflightChecklist report={preflight} />
      </SectionCard>

      {evalRun ? (
        <ApprovalDialog
          open={approving}
          onClose={() => setApproving(false)}
          patch={patch}
          template={template}
          copy={copy}
          sources={sources}
          evalRun={evalRun}
          candidate={candidate}
          baseVersion={baseVersion}
          bot={bot}
          busy={busy}
          onApprove={onApprove}
        />
      ) : null}
    </div>
  );
}

// ═══════════════════════════ the right-hand panel ═══════════════════════════

function AuthorizationPane({
  patch,
  template,
  sources,
  actorId,
  busy,
  canAttest,
  taskByKey,
  onProvide,
  onUnknown,
}: {
  patch: Patch;
  template: ArticleTemplate | null;
  sources: readonly ProvenanceSource[];
  actorId: string;
  busy: boolean;
  canAttest: boolean;
  taskByKey: Map<string, PolicyTask>;
  onProvide: (
    key: FactKey,
    value: FactValue,
    provenance: AuthoritativeProvenance
  ) => Promise<boolean>;
  onUnknown: (key: FactKey) => Promise<boolean>;
}) {
  const unknown = unknownFactKeys(patch);
  const total = patch.factInputs.length;

  return (
    <section aria-labelledby="authorize-heading" className="flex min-w-0 flex-col bg-surface">
      <header className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="authorize-heading"
            className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight text-ink"
          >
            <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-accent" />
            What the business authorizes
          </h2>
          {/* Neutral while facts are unknown: this is a count, not a shortfall. */}
          <Badge variant={unknown.length === 0 ? 'ok' : 'neutral'}>
            {total - unknown.length} of {total} authorized
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          These fields start empty and stay empty until you fill them. Values only — countries,
          day counts, amounts, yes/no. There is no box here for policy prose, because the
          sentence is composed from reviewed copy; you supply the facts it is written around.
        </p>
      </header>

      {total === 0 ? (
        <p className="px-4 py-6 text-center text-[0.8125rem] text-ink-subtle sm:px-5">
          This template needs no facts, so there is nothing to authorize.
        </p>
      ) : (
        <ul className="flex min-w-0 flex-col divide-y divide-line">
          {patch.factInputs.map((input) => (
            <FactAuthorizationRow
              key={String(input.key)}
              input={input}
              slots={slotsForFactKey(patch, input.key)}
              accepts={acceptedTypesForKey(patch, template, input.key)}
              sources={sources}
              actorId={actorId}
              task={taskByKey.get(String(input.key)) ?? null}
              busy={busy}
              canAttest={canAttest}
              onProvide={onProvide}
              onUnknown={onUnknown}
            />
          ))}
        </ul>
      )}

      <p className="flex items-start gap-2 border-t border-line bg-surface-2/50 px-4 py-2.5 text-xs leading-relaxed text-ink-muted sm:px-5">
        <CircleDot aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-ink-subtle" />
        Leaving something unknown is a complete outcome. The patch stops here, the task goes to
        whoever knows, and the bot keeps saying it does not know — which is true.
      </p>
    </section>
  );
}

// ═══════════════════════════ small parts ═══════════════════════════

function StageRail({ stages }: { stages: ReturnType<typeof stagesFor> }) {
  return (
    <ol className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {stages.map((stage, i) => (
        <li
          key={stage.key}
          className={cn(
            'flex min-w-0 flex-col gap-1 rounded-lg border px-3 py-2.5',
            stage.done
              ? 'border-ok-line bg-ok-soft/40'
              : stage.blocked
                ? 'border-line bg-surface-2/60'
                : 'border-accent-line bg-surface'
          )}
        >
          <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink">
            {stage.done ? (
              <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0 text-ok" />
            ) : (
              <span
                aria-hidden="true"
                className="tabular flex size-3.5 shrink-0 items-center justify-center rounded-full border border-line-strong text-[0.5rem] text-ink-subtle"
              >
                {i + 1}
              </span>
            )}
            {stage.label}
          </span>
          <span className="min-w-0 break-words text-xs leading-relaxed text-ink-subtle">
            {stage.detail}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Step({
  n,
  title,
  children,
  action,
  done,
  blocked,
  blockedReason,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
  action: React.ReactNode;
  done: boolean;
  blocked: boolean;
  blockedReason: string | null;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-2.5 rounded-lg border px-3 py-3 sm:px-4',
        done ? 'border-ok-line bg-ok-soft/25' : 'border-line'
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h3 className="flex min-w-0 items-center gap-2 text-[0.8125rem] font-semibold text-ink">
          <Badge variant={done ? 'ok' : 'outline'} className="tabular">
            {n}
          </Badge>
          {title}
        </h3>
        <div className="shrink-0">{action}</div>
      </div>
      <div className="max-w-3xl text-[0.8125rem] leading-relaxed text-ink-muted">{children}</div>
      {blocked && blockedReason ? (
        <p className="rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-xs leading-relaxed text-ink-muted">
          {blockedReason}
        </p>
      ) : null}
    </div>
  );
}

/** Compact result of the newest run, with the detail deliberately living on /tests. */
function EvalSummaryStrip({ run, matchesRevision }: { run: EvalRun; matchesRevision: boolean }) {
  const s = run.summary;
  const regressed = s.regressedScenarioIds.length;
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-line bg-surface-2/60 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={regressed > 0 ? 'danger' : 'ok'}>
          {regressed > 0 ? `${regressed} regressed` : 'no regressions'}
        </Badge>
        <Badge variant="outline" className="tabular">
          {s.candidatePassCount}/{s.totalScenarios} pass on candidate
        </Badge>
        <Badge variant="outline" className="tabular">
          {s.basePassCount}/{s.totalScenarios} pass on live
        </Badge>
        {s.fixedScenarioIds.length > 0 ? (
          <Badge variant="accent" className="tabular">
            {s.fixedScenarioIds.length} fixed
          </Badge>
        ) : null}
        {!matchesRevision ? <Badge variant="warn">from an earlier revision</Badge> : null}
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-ink-subtle">
        <span className="font-mono">{truncateId(String(run.id), 18)}</span>
        <span>{shortDateTime(run.createdAt)}</span>
        <Link
          href="/tests"
          className="rounded font-medium text-accent underline underline-offset-2 hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Full comparison on Tests
        </Link>
      </p>
    </div>
  );
}
