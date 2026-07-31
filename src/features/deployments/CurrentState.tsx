'use client';

/**
 * What is live, right now, with no interpretation layered on top.
 *
 * Three numbers a release console must never be vague about: which immutable version the
 * primary pointer names, what posture the deployment is in, and which generation the next
 * compare-and-swap will be tested against.
 */

import * as React from 'react';
import { Boxes, GitCommitVertical, Hash } from 'lucide-react';
import type {
  BrainVersion,
  Deployment,
  DeploymentTransition,
  EvalRun,
} from '@/core/types';
import { formatBps, formatRelativeTime, formatTimestamp } from '@/lib/workspace/format';
import { Badge } from '@/components/ui/Badge';
import { KeyValueList } from '@/components/shell/KeyValueList';
import { SectionCard } from '@/components/shell/SectionCard';
// No posture badge in this card's header slot: the posture is already stated in the page
// header and spelled out in the sentence below, and a shrink-0 badge in the header truncates
// the card title at 320px.
import { CommandBadge, HashChip, postureSentence } from './atoms';
import {
  actorName,
  candidateVersionId,
  newestRunForVersion,
  passCountFor,
  versionById,
  versionLabel,
} from './lib/model';

export interface CurrentStateProps {
  deployment: Deployment;
  versions: readonly BrainVersion[];
  transitions: readonly DeploymentTransition[];
  evalRuns: readonly EvalRun[];
  now: number;
}

export function CurrentState({
  deployment,
  versions,
  transitions,
  evalRuns,
  now,
}: CurrentStateProps) {
  const primary = versionById(versions, deployment.primaryVersionId);
  const candidateId = candidateVersionId(deployment);
  const candidate = versionById(versions, candidateId);
  const lastTransition = transitions.length > 0 ? transitions[transitions.length - 1] : null;

  return (
    <SectionCard
      icon={<Boxes />}
      title="Current state"
      description="The primary pointer, the posture and the generation. Everything else on this page is history or intent."
      provenance="executed"
      provenanceDetail="Read from the deployment record in this browser's workspace store."
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Cell
            label="Live version"
            icon={<GitCommitVertical />}
            value={versionLabel(primary)}
            below={
              primary ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  <HashChip value={String(primary.id)} chars={14} label="version id" />
                  <HashChip
                    value={String(primary.manifestHash)}
                    chars={12}
                    label="manifest hash"
                  />
                </span>
              ) : (
                <span className="text-xs text-danger-ink">
                  The deployment points at a version that is not in the store.
                </span>
              )
            }
          />
          <Cell
            label="Generation"
            icon={<Hash />}
            value={<span className="tabular">{deployment.generation}</span>}
            below={
              <p className="text-xs leading-relaxed text-ink-subtle">
                The next transition compare-and-swaps on this number. It only ever goes up, and it
                moves on preview and stage too — not just on promotion.
              </p>
            }
          />
          <Cell
            label="Last change"
            value={formatRelativeTime(String(deployment.updatedAt), now)}
            below={
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-ink-subtle">
                  {formatTimestamp(String(deployment.updatedAt))} ·{' '}
                  {actorName(String(deployment.updatedBy))}
                </span>
                {lastTransition ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <CommandBadge command={lastTransition.command} />
                    <span className="tabular text-xs text-ink-subtle">
                      gen {lastTransition.fromGeneration} → {lastTransition.toGeneration}
                    </span>
                  </span>
                ) : (
                  <span className="text-xs text-ink-subtle">
                    No transition has been recorded yet — this is the seeded starting state.
                  </span>
                )}
              </div>
            }
          />
        </div>

        <p className="rounded-lg border border-line bg-surface-2 px-4 py-3 text-[0.8125rem] leading-relaxed text-ink-muted">
          {postureSentence(deployment.posture)}
        </p>

        {candidate ? (
          <StagedCandidate
            deployment={deployment}
            candidate={candidate}
            evalRuns={evalRuns}
            now={now}
          />
        ) : null}

        {primary ? (
          <KeyValueList
            items={[
              { id: 'label', label: 'Version label', value: versionLabel(primary) },
              {
                id: 'note',
                label: 'Note',
                value:
                  primary.note.trim().length > 0 ? (
                    primary.note
                  ) : (
                    <span className="text-ink-subtle">—</span>
                  ),
              },
              {
                id: 'parent',
                label: 'Parent version',
                value: primary.parentVersionId ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span>{versionLabel(versionById(versions, primary.parentVersionId))}</span>
                    <HashChip
                      value={String(primary.parentVersionId)}
                      chars={14}
                      label="parent version id"
                    />
                  </span>
                ) : (
                  <span className="text-ink-subtle">None — this is the root version.</span>
                ),
              },
              {
                id: 'compiled',
                label: 'Compiled from',
                value: primary.compiledFromPatch ? (
                  <span className="tabular">
                    patch {String(primary.compiledFromPatch.patchId)} · revision{' '}
                    {primary.compiledFromPatch.patchRevision}
                  </span>
                ) : (
                  <span className="text-ink-subtle">
                    Not compiled from a patch — this is the seeded brain.
                  </span>
                ),
                mono: primary.compiledFromPatch !== null,
              },
              {
                id: 'created',
                label: 'Created',
                value: `${formatTimestamp(String(primary.createdAt))} · ${actorName(String(primary.createdBy))}`,
              },
              {
                id: 'contents',
                label: 'Manifest contents',
                value: (
                  <span className="tabular">
                    {primary.manifest.articles.length} articles · {primary.manifest.facts.length}{' '}
                    fact snapshots · {primary.manifest.products.length} products ·{' '}
                    {primary.manifest.templates.length} reviewed templates
                  </span>
                ),
              },
            ]}
          />
        ) : null}
      </div>
    </SectionCard>
  );
}

function Cell({
  label,
  value,
  below,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  below?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-surface-2/60 p-4">
      <span className="flex items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
        {icon ? (
          <span aria-hidden="true" className="text-ink-subtle [&>svg]:size-3.5">
            {icon}
          </span>
        ) : null}
        {label}
      </span>
      <span className="min-w-0 break-words text-base font-semibold tracking-tight text-ink">
        {value}
      </span>
      {below ? <div className="min-w-0">{below}</div> : null}
    </div>
  );
}

/**
 * The staged / previewing candidate.
 *
 * There is NO canary lift chart here, and there is not going to be one. No shopper traffic is
 * routed in this demo, so there is no exposure to measure and no lift to observe; a curve
 * drawn from nothing would be exactly the fabricated evidence this product exists to argue
 * against. What can be shown honestly is the allocation that was recorded and the replay of
 * the frozen suite against this exact version.
 */
function StagedCandidate({
  deployment,
  candidate,
  evalRuns,
  now,
}: {
  deployment: Deployment;
  candidate: BrainVersion;
  evalRuns: readonly EvalRun[];
  now: number;
}) {
  const replay = newestRunForVersion(evalRuns, candidate.id);
  const counts = replay ? passCountFor(replay) : null;
  const allocation =
    deployment.posture.state === 'staged' ? formatBps(deployment.posture.canaryBps) : null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-accent-line bg-accent-soft/40 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
          Attached candidate
        </span>
        <span className="text-sm font-semibold text-ink">{versionLabel(candidate)}</span>
        <HashChip value={String(candidate.id)} chars={14} label="candidate version id" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            Staged allocation
          </span>
          <span className="tabular text-lg font-semibold text-ink">{allocation ?? 'None'}</span>
          <span className="text-xs leading-relaxed text-ink-subtle">
            {allocation
              ? 'Recorded on the deployment record. This demo routes no shopper traffic, so it is a stored intent — not observed exposure.'
              : 'Preview posture: the candidate is attached but carries no allocation.'}
          </span>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            Replay of the frozen suite
          </span>
          {counts && replay ? (
            <>
              <span className="tabular text-lg font-semibold text-ink">
                {counts.passed}
                <span className="text-ink-subtle">/{counts.total}</span>
              </span>
              <span className="text-xs leading-relaxed text-ink-subtle">
                Scenarios passing on this exact version, from the run recorded{' '}
                {formatRelativeTime(String(replay.run.createdAt), now)}.
                {replay.run.summary.regressedScenarioIds.length > 0 ? (
                  <>
                    {' '}
                    <span className="font-medium text-danger-ink">
                      {replay.run.summary.regressedScenarioIds.length} regression
                      {replay.run.summary.regressedScenarioIds.length === 1 ? '' : 's'} — promotion
                      is blocked.
                    </span>
                  </>
                ) : null}
              </span>
            </>
          ) : (
            <>
              <span className="text-lg font-semibold text-ink-subtle">Not run</span>
              <span className="text-xs leading-relaxed text-ink-subtle">
                No evaluation has been recorded against this version. Promotion requires one, so
                this is the next step, not an optional extra.
              </span>
            </>
          )}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-ink-muted">
        <Badge variant="outline" size="sm" className="mr-1.5 align-[1px]">
          No lift chart
        </Badge>
        There is no observed conversion, revenue or lift figure for a staged candidate here,
        because no shopper traffic is being routed to it. The evidence a canary can honestly
        offer in this workspace is the allocation above and the deterministic replay beside it.
      </p>
    </div>
  );
}
