'use client';

import * as React from 'react';
import { PenLine, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { formatFactValue } from '@/core/runtime/render';
import type {
  ApprovedCopy,
  ArticleTemplate,
  Bot,
  BrainVersion,
  EvalRun,
  Patch,
  ProvenanceSource,
} from '@/core/types';
import { cn } from '@/lib/cn';
import {
  composePreview,
  describeSource,
  effectiveFromLabel,
  previewText,
  providedFactInputs,
  shortDateTime,
  truncateId,
} from './model';

export interface ApprovalDialogProps {
  open: boolean;
  onClose: () => void;
  patch: Patch;
  template: ArticleTemplate | null;
  copy: readonly ApprovedCopy[];
  sources: readonly ProvenanceSource[];
  evalRun: EvalRun;
  candidate: BrainVersion | null;
  baseVersion: BrainVersion | null;
  bot: Bot;
  busy: boolean;
  onApprove: (comment: string) => Promise<boolean>;
}

type ConfirmKey = 'facts' | 'wording' | 'tests' | 'scope';

const CONFIRM_ORDER: ConfirmKey[] = ['facts', 'wording', 'tests', 'scope'];

/**
 * APPROVAL IS A SIGNATURE, so the dialog makes you look at the four things being signed
 * before it will let you sign them: the facts and where each came from, the exact wording a
 * shopper will read, the test result, and how far this can travel once promoted.
 *
 * The approval record stores the patch revision, the behaviour hash, the candidate manifest
 * hash and the eval summary hash — so it signs THIS content, not "this patch". Any later
 * edit bumps the revision and the signature stops matching. That is stated on screen.
 */
export function ApprovalDialog({
  open,
  onClose,
  patch,
  template,
  copy,
  sources,
  evalRun,
  candidate,
  baseVersion,
  bot,
  busy,
  onApprove,
}: ApprovalDialogProps) {
  const [confirmed, setConfirmed] = React.useState<Record<ConfirmKey, boolean>>({
    facts: false,
    wording: false,
    tests: false,
    scope: false,
  });
  const [comment, setComment] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [touched, setTouched] = React.useState(false);

  // Reopening starts from zero: a half-remembered tick from last time is not a confirmation.
  React.useEffect(() => {
    if (!open) {
      setConfirmed({ facts: false, wording: false, tests: false, scope: false });
      setComment('');
      setTouched(false);
    }
  }, [open]);

  const provided = providedFactInputs(patch);
  const wording = previewText(composePreview(template, copy, patch));
  const regressions = evalRun.summary.regressedScenarioIds.length;
  const allConfirmed = CONFIRM_ORDER.every((k) => confirmed[k]);
  const commentOk = comment.trim().length > 0;
  const ready = allConfirmed && commentOk && regressions === 0;

  async function submit() {
    setTouched(true);
    if (!ready) return;
    setSubmitting(true);
    const ok = await onApprove(comment.trim());
    setSubmitting(false);
    if (ok) onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      dismissOnBackdrop={false}
      title="Approve this patch"
      description="You are signing exact content, not a title. Read each block and confirm it."
      footer={
        <>
          <span className="mr-auto text-xs text-ink-subtle">
            {CONFIRM_ORDER.filter((k) => confirmed[k]).length} of {CONFIRM_ORDER.length} confirmed
          </span>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            leadingIcon={<PenLine />}
            loading={submitting}
            disabled={busy || !ready}
            onClick={submit}
          >
            Sign this approval
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Block
          index={1}
          title="The facts, their sources and when they take effect"
          checked={confirmed.facts}
          onCheck={(v) => setConfirmed((c) => ({ ...c, facts: v }))}
          confirmLabel="These values are correct, and each one really came from the source named."
          invalid={touched && !confirmed.facts}
        >
          {provided.length === 0 ? (
            <p className="text-[0.8125rem] text-ink-subtle">
              This patch authorizes no facts. Nothing about your policy changes.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {provided.map((input) => (
                <li key={String(input.key)} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <code className="font-mono text-[0.6875rem] text-ink-subtle">
                      {String(input.key)}
                    </code>
                    <span className="min-w-0 break-words text-[0.8125rem] font-medium text-ink">
                      {formatFactValue(input.value)}
                    </span>
                  </div>
                  <p className="min-w-0 break-words text-xs text-ink-muted">
                    {describeSource(input.provenance, sources)}
                  </p>
                  <p className="text-[0.6875rem] text-ink-subtle">
                    {effectiveFromLabel(input.provenance)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Block>

        <Block
          index={2}
          title="The exact wording a shopper will read"
          checked={confirmed.wording}
          onCheck={(v) => setConfirmed((c) => ({ ...c, wording: v }))}
          confirmLabel="I have read this sentence and I am happy for customers to receive it."
          invalid={touched && !confirmed.wording}
        >
          <p className="min-w-0 break-words rounded-lg border border-line bg-surface px-3 py-2.5 text-[0.875rem] leading-relaxed text-ink">
            {wording || <span className="italic text-ink-subtle">Nothing composes yet.</span>}
          </p>
          <p className="mt-1.5 text-xs text-ink-subtle">
            Assembled from reviewed copy blocks plus the values above. Nobody typed it, and
            approving does not let anyone edit it.
          </p>
        </Block>

        <Block
          index={3}
          title="The test result this approval is bound to"
          checked={confirmed.tests}
          onCheck={(v) => setConfirmed((c) => ({ ...c, tests: v }))}
          confirmLabel="I accept this run as the evidence that the candidate behaves."
          invalid={touched && !confirmed.tests}
        >
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-[0.8125rem] sm:grid-cols-2">
            <Row label="Run" value={truncateId(String(evalRun.id), 18)} mono />
            <Row label="Run at" value={shortDateTime(evalRun.createdAt)} />
            <Row
              label="Scenarios"
              value={`${evalRun.summary.candidatePassCount} of ${evalRun.summary.totalScenarios} pass on the candidate`}
            />
            <Row label="Fixed" value={`${evalRun.summary.fixedScenarioIds.length}`} />
            <Row
              label="Regressed"
              value={
                regressions === 0 ? (
                  '0 — nothing that worked stopped working'
                ) : (
                  <span className="font-semibold text-danger-ink">
                    {regressions} — approval is refused
                  </span>
                )
              }
            />
            <Row label="Suite version" value={truncateId(String(evalRun.suiteVersionId), 18)} mono />
          </dl>
        </Block>

        <Block
          index={4}
          title="How far this can travel"
          checked={confirmed.scope}
          onCheck={(v) => setConfirmed((c) => ({ ...c, scope: v }))}
          confirmLabel="I understand the scope this authorizes."
          invalid={touched && !confirmed.scope}
        >
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-[0.8125rem] sm:grid-cols-2">
            <Row label="Bot" value={bot.name} />
            <Row
              label="Replaces"
              value={baseVersion ? baseVersion.label : String(patch.baseVersionId)}
            />
            <Row
              label="Candidate"
              value={candidate ? candidate.label : String(patch.candidateVersionId ?? '—')}
            />
            <Row label="Scope" value="Every shopper conversation on this bot, once promoted." />
          </dl>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            Approving does not deploy anything. It authorizes a promotion, which is performed
            separately on Deployments — where you can preview it, run it as a canary first, and
            roll it back in one action afterwards.
          </p>
        </Block>

        <div className="flex flex-col gap-2 rounded-lg border border-accent-line bg-accent-soft/50 px-3 py-3">
          <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-ink">
            <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-accent" />
            Your signature covers this exact content
          </p>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
            <Row label="Patch revision" value={String(patch.revision)} mono />
            <Row label="Behaviour hash" value={truncateId(String(patch.behaviorHash), 16)} mono />
            <Row
              label="Candidate manifest"
              value={truncateId(String(candidate?.manifestHash ?? '—'), 16)}
              mono
            />
            <Row label="Eval summary" value={truncateId(String(evalRun.summaryHash), 16)} mono />
          </dl>
          <p className="text-xs leading-relaxed text-ink-muted">
            Change one authorized value after this and the patch revision moves, the signature
            stops matching, and promotion is refused until it is approved again. Restoring the old
            value does not resurrect this approval — the revision has already moved on.
          </p>
        </div>

        <Input
          id="approval-comment"
          label="Sign-off note"
          inputSize="md"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="e.g. checked against the carrier contract with Dana"
          hint="Stored on the approval with your name. Say what you checked."
          error={touched && !commentOk ? 'Add a short note — it is part of the record.' : undefined}
        />

        {regressions > 0 ? (
          <p role="alert" className="rounded-lg border-2 border-danger bg-danger-soft px-3 py-2.5 text-[0.8125rem] text-ink">
            This run regressed {regressions} scenario{regressions === 1 ? '' : 's'}. Approval is
            refused while that is true, and there is no override.
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

function Block({
  index,
  title,
  children,
  checked,
  onCheck,
  confirmLabel,
  invalid,
}: {
  index: number;
  title: string;
  children: React.ReactNode;
  checked: boolean;
  onCheck: (v: boolean) => void;
  confirmLabel: string;
  invalid: boolean;
}) {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-2.5 rounded-xl border px-3 py-3 sm:px-4',
        checked ? 'border-ok-line bg-ok-soft/30' : invalid ? 'border-danger-line' : 'border-line'
      )}
    >
      <h3 className="flex items-center gap-2 text-[0.8125rem] font-semibold text-ink">
        <Badge variant={checked ? 'ok' : 'outline'} className="tabular">
          {index}
        </Badge>
        {title}
      </h3>
      <div className="min-w-0">{children}</div>
      <Checkbox
        checked={checked}
        onChange={(e) => onCheck(e.target.checked)}
        label={confirmLabel}
        containerClassName="border-t border-line pt-2.5"
      />
    </section>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <dt className="text-ink-subtle">{label}</dt>
      <dd className={cn('min-w-0 break-all text-ink', mono && 'font-mono text-[0.6875rem]')}>
        {value}
      </dd>
    </div>
  );
}
