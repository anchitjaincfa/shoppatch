'use client';

/**
 * Revocation, with the consequence stated BEFORE the confirm.
 *
 * The framing here is deliberate and it is the point of the whole screen: revoking a fact a
 * deployed article depends on makes the bot start abstaining on that topic immediately. That
 * is the correct, safe outcome — the store stops making a claim it can no longer stand
 * behind — so the UI presents it as a consequence to understand, not an error to avoid.
 */

import * as React from 'react';
import { CircleSlash, FileWarning, MessageSquareOff, ShieldAlert } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { RevocationImpact } from '../lib/derive';
import { describeFactValue, formatDateTime } from '../lib/format';
import { DetailPanel, Mono } from './chrome';

export interface RevokeFactDialogProps {
  impact: RevocationImpact | null;
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
  /** False when the actor lacks the capability. The dialog explains rather than hides. */
  permitted: boolean;
  error: string | null;
}

export function RevokeFactDialog({
  impact,
  open,
  onClose,
  onConfirm,
  busy,
  permitted,
  error,
}: RevokeFactDialogProps) {
  if (!impact) return null;

  const { fact, articles, questions } = impact;
  const blocking = articles.length > 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      dismissOnBackdrop={false}
      title={
        <span className="flex flex-wrap items-center gap-2">
          Revoke <Mono className="text-base">{String(fact.key)}</Mono>
          <Badge variant="outline">revision {fact.revision}</Badge>
        </span>
      }
      description="Read what changes before you confirm. Revocation takes effect on the next turn, on every version at once."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={onConfirm}
            loading={busy}
            loadingLabel="Revoking…"
            disabled={!permitted || impact.alreadyRevoked}
            leadingIcon={<CircleSlash />}
          >
            {impact.alreadyRevoked ? 'Already revoked' : 'Revoke and start abstaining'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error ? (
          <Alert tone="danger" title="Revocation failed">
            {error}
          </Alert>
        ) : null}

        {!permitted ? (
          <Alert tone="warn" title="You do not have the capability to revoke facts">
            Revocation requires <Mono>fact.attest</Mono>. Ask a client admin or agency admin to
            perform it.
          </Alert>
        ) : null}

        <DetailPanel title="The value being withdrawn">
          <p className="text-sm leading-relaxed text-ink">{describeFactValue(fact.value)}</p>
          <p className="mt-2 text-xs text-ink-subtle">
            Attested {formatDateTime(fact.createdAt)} · <Mono>{String(fact.id)}</Mono>
          </p>
        </DetailPanel>

        {/* ── what stops working ───────────────────────────────────────── */}
        <section className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <FileWarning aria-hidden="true" className="size-4 text-ink-subtle" />
            Articles that stop rendering
            <Badge variant={blocking ? 'danger' : 'neutral'}>{articles.length}</Badge>
          </h3>
          {articles.length === 0 ? (
            <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
              {impact.notInDeployedVersion
                ? 'This revision is not embedded in the deployed version, so no live article depends on it. Revoking it changes nothing the bot says today; it only guarantees the value can never resolve again.'
                : 'No deployed article binds a slot to this fact, so nothing the bot currently answers depends on it.'}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {articles.map((view) => (
                <li
                  key={String(view.article.id)}
                  className="rounded-lg border border-danger-line bg-danger-soft/50 px-3 py-2"
                >
                  <p className="text-[0.8125rem] font-medium text-ink">{view.article.title}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    topic <span className="font-medium text-ink">{view.article.topic}</span> ·{' '}
                    <Mono className="text-[0.6875rem]">{String(view.article.id)}</Mono>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ── which questions go unanswered ────────────────────────────── */}
        <section className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <MessageSquareOff aria-hidden="true" className="size-4 text-ink-subtle" />
            Questions the bot will decline to answer
            <Badge variant={questions.length > 0 ? 'warn' : 'neutral'}>{questions.length}</Badge>
          </h3>
          {questions.length === 0 ? (
            <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
              No scenario in the frozen eval suite asserts this fact or an article that needs
              it, so nothing in the regression suite changes.
            </p>
          ) : (
            <>
              <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
                These are the frozen eval suite's own scenario utterances, not illustrations — the
                assertions that pin them will start failing on the next run.
              </p>
              <ul className="flex flex-col gap-2">
                {questions.map((q) => (
                  <li
                    key={String(q.scenarioId)}
                    className="rounded-lg border border-line bg-surface-2 px-3 py-2"
                  >
                    <p className="text-[0.8125rem] leading-relaxed text-ink">
                      &ldquo;{q.question}&rdquo;
                    </p>
                    <p className="mt-1 text-xs text-ink-subtle">
                      {q.scenarioName} ·{' '}
                      {q.because === 'cites_fact'
                        ? 'asserts this fact is cited'
                        : 'asserts the affected article is cited'}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {/* ── the honest framing ───────────────────────────────────────── */}
        <Alert
          tone={blocking ? 'warn' : 'info'}
          icon={<ShieldAlert />}
          title="Abstaining is the correct outcome here"
        >
          The bot will say it does not have that answer rather than quoting a value the store
          has withdrawn. That is not a regression — it is the guarantee working. Answering
          resumes the moment a replacement revision is attested, compiled and promoted.
        </Alert>

        {/* ── the overlay mechanics ────────────────────────────────────── */}
        <DetailPanel title="Revocation overlay">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="tabular rounded-md border border-line bg-surface px-2 py-1 font-mono text-xs text-ink-muted">
              generation {impact.generationBefore}
            </span>
            <span aria-hidden="true" className="text-ink-subtle">
              →
            </span>
            <span className="tabular rounded-md border border-accent-line bg-accent-soft px-2 py-1 font-mono text-xs text-accent-soft-ink">
              generation {impact.generationAfter}
            </span>
          </div>
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink-muted">
            Revocation lives outside the immutable brain version because it has to take effect
            without recompiling every version that ever embedded the fact — so instead it is a
            separate overlay, pinned by generation on every run and every eval, which is what
            keeps those runs reproducible rather than quietly clock-dependent.
          </p>
        </DetailPanel>
      </div>
    </Dialog>
  );
}
