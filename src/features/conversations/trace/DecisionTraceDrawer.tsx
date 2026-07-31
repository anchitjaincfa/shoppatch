'use client';

import * as React from 'react';
import { Cpu, MessageSquareQuote, ScanSearch, ShieldAlert, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { Drawer } from '@/components/ui/Drawer';
import { KeyValueList } from '@/components/shell/KeyValueList';
import { ProvenanceBadge } from '@/components/shell/ProvenanceBadge';
import type { BotRun, Conversation, GapCluster, GapEvent } from '@/core/types';
import {
  OUTCOME_BLURB,
  OUTCOME_LABEL,
  OUTCOME_TONE,
  REASON_BLURB,
  REASON_LABEL,
  fmtDateTime,
  intentLabel,
  reasonTone,
} from '../lib/labels';
import { clusterHref, tierFor } from '../lib/derive';
import type { ManifestLens } from '../lib/manifest';
import { ActionsAndActs } from './ActionsAndActs';
import { FactResolutions } from './FactResolutions';
import { ProductCandidates } from './ProductCandidates';
import { RetrievalTrace } from './RetrievalTrace';
import { SegmentProvenance } from './SegmentProvenance';
import { SlotState } from './SlotState';
import { Mono, TraceGroup } from './primitives';

export interface DecisionTraceDrawerProps {
  open: boolean;
  onClose: () => void;
  run: BotRun | null;
  conversation: Conversation | null;
  /** The shopper message this turn answered, for context at the top. */
  shopperText: string | null;
  lens: ManifestLens;
  gap: GapEvent | null;
  cluster: GapCluster | null;
  /** 1-based position of this bot turn in the conversation. */
  turnNumber: number;
}

/**
 * The decision trace inspector.
 *
 * It renders the ACTUAL DecisionFrame the store recorded — no summarising, no rounding of
 * the awkward parts. Groups are separated generously and every number is monospaced, because
 * the job here is the same one a debugger has: let someone who does not believe you check.
 */
export function DecisionTraceDrawer({
  open,
  onClose,
  run,
  conversation,
  shopperText,
  lens,
  gap,
  cluster,
  turnNumber,
}: DecisionTraceDrawerProps) {
  const frame = run?.frame ?? null;

  return (
    <Drawer
      open={open && frame !== null}
      onClose={onClose}
      width="xl"
      title="Decision trace"
      description={
        conversation ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Bot turn {turnNumber}</span>
            <span aria-hidden="true" className="text-ink-subtle">
              ·
            </span>
            <Mono>{conversation.externalId}</Mono>
            {run ? (
              <>
                <span aria-hidden="true" className="text-ink-subtle">
                  ·
                </span>
                <span className="text-ink-subtle">{fmtDateTime(run.createdAt)}</span>
              </>
            ) : null}
          </span>
        ) : undefined
      }
      /* The tier badge deliberately lives in the Verdict group rather than the drawer header:
         it is a focusable tooltip trigger, and as the header's first focusable it would be
         auto-focused on open, leaving its tooltip covering the panel until you tabbed away. */
    >
      {frame && run ? (
        <div className="flex min-w-0 flex-col gap-6 pb-4">
          {/* ── verdict ───────────────────────────────────────────────── */}
          <TraceGroup
            title="Verdict"
            icon={<ScanSearch />}
            hint="The terminal disposition, and the code that says exactly why."
            aside={
              conversation ? (
                <ProvenanceBadge
                  tier={tierFor(conversation)}
                  detail={
                    tierFor(conversation) === 'executed'
                      ? 'This frame was produced by the runtime in your browser.'
                      : 'Seeded script replayed through the real runtime at bootstrap.'
                  }
                  tooltipSide="left"
                />
              ) : null
            }
          >
            <div className="flex flex-col gap-3">
              {shopperText ? (
                <p className="flex min-w-0 gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-[0.8125rem] leading-relaxed text-ink-muted">
                  <MessageSquareQuote
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-ink-subtle"
                  />
                  <span className="min-w-0 break-words">{shopperText}</span>
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={OUTCOME_TONE[frame.outcome]} size="md" dot>
                  {OUTCOME_LABEL[frame.outcome]}
                </Badge>
                <Mono>outcome: {frame.outcome}</Mono>
                <Badge variant={reasonTone(frame.reasonCode)} size="md">
                  {REASON_LABEL[frame.reasonCode]}
                </Badge>
                <Mono>reasonCode: {frame.reasonCode}</Mono>
              </div>

              <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
                {OUTCOME_BLURB[frame.outcome]} {REASON_BLURB[frame.reasonCode]}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
                <span>
                  intent <Mono>{frame.intent}</Mono>{' '}
                  <span className="text-ink-subtle">({intentLabel(frame.intent)})</span>
                </span>
                <span>
                  playbook{' '}
                  {frame.playbookId ? (
                    <Mono>{String(frame.playbookId)}</Mono>
                  ) : (
                    <span className="text-ink-subtle">none</span>
                  )}
                </span>
                {frame.objections.length > 0 ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    objections
                    {/* The runtime can match one objection through several cues, so the label
                        alone is not unique — index it. */}
                    {frame.objections.map((o, i) => (
                      <Mono key={`${o.label}-${i}`} title={`cues: ${o.matchedCues.join(', ')}`}>
                        {o.label}
                      </Mono>
                    ))}
                  </span>
                ) : null}
                {frame.escalationTriggerId ? (
                  <span>
                    escalation trigger <Mono>{frame.escalationTriggerId}</Mono>
                  </span>
                ) : null}
              </div>

              {gap ? (
                <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-warn-line bg-warn-soft px-3 py-2.5">
                  <p className="flex items-center gap-2 text-[0.8125rem] font-semibold text-ink">
                    <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warn" />
                    Coverage gap recorded
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    The store wrote a GapEvent for this turn — evidence of demand, never
                    evidence of the answer. Question captured:{' '}
                    <span className="text-ink">“{gap.question}”</span>
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-ink-subtle">
                    <Mono>{String(gap.id)}</Mono>
                    <Mono>{gap.reasonCode}</Mono>
                    {cluster ? (
                      <Link
                        href={clusterHref(cluster.id)}
                        className="font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
                      >
                        joins cluster “{cluster.label}” ({cluster.memberGapIds.length} gaps) →
                      </Link>
                    ) : (
                      <span>
                        not clustered yet — run analysis to group it with its neighbours.
                      </span>
                    )}
                  </p>
                </div>
              ) : null}

              {frame.firedGuardrail ? (
                <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-danger-line bg-danger-soft px-3 py-2.5">
                  <p className="flex items-center gap-2 text-[0.8125rem] font-semibold text-ink">
                    <ShieldAlert aria-hidden="true" className="size-4 shrink-0 text-danger" />
                    Guardrail fired
                  </p>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <Mono>{frame.firedGuardrail.kind}</Mono>
                    blocked segment:
                    <span className="text-danger-ink line-through">
                      “{frame.firedGuardrail.blockedSegmentText}”
                    </span>
                  </p>
                </div>
              ) : null}
            </div>
          </TraceGroup>

          <SegmentProvenance frame={frame} lens={lens} />
          <RetrievalTrace frame={frame} lens={lens} />
          <FactResolutions frame={frame} />
          <SlotState frame={frame} />
          <ProductCandidates frame={frame} lens={lens} />
          <ActionsAndActs frame={frame} lens={lens} />

          {/* ── engine & snapshot ─────────────────────────────────────── */}
          <TraceGroup
            title="Engine & snapshot"
            icon={<Cpu />}
            hint="A change to intent detection or rendering can change output with an unchanged brain hash, so every run pins both."
            aside={<Badge variant="outline">{frame.engineMode}</Badge>}
          >
            <KeyValueList
              density="compact"
              items={[
                {
                  id: 'version',
                  label: 'Brain version',
                  mono: true,
                  value: String(run.snapshot.versionId),
                  hint: lens.version ? lens.version.label : undefined,
                },
                {
                  id: 'manifest',
                  label: 'Manifest hash',
                  mono: true,
                  value: String(run.snapshot.manifestHash),
                },
                {
                  id: 'overlay',
                  label: 'Revocation overlay',
                  mono: true,
                  value: `generation ${run.snapshot.overlayGeneration}`,
                  hint: 'Revocation lives outside the immutable manifest and is pinned per run, so reproducibility survives it.',
                },
                {
                  id: 'retriever',
                  label: 'retriever',
                  mono: true,
                  value: frame.engine.retriever,
                },
                { id: 'renderer', label: 'renderer', mono: true, value: frame.engine.renderer },
                {
                  id: 'slotExtractor',
                  label: 'slotExtractor',
                  mono: true,
                  value: frame.engine.slotExtractor,
                },
                {
                  id: 'guardrails',
                  label: 'guardrails',
                  mono: true,
                  value: frame.engine.guardrails,
                },
                {
                  id: 'assertions',
                  label: 'assertions',
                  mono: true,
                  value: frame.engine.assertions,
                },
                { id: 'runId', label: 'Bot run', mono: true, value: String(run.id) },
              ]}
            />
          </TraceGroup>
        </div>
      ) : null}
    </Drawer>
  );
}
