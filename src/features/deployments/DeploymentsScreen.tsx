'use client';

/**
 * The release console.
 *
 * Reads exclusively from `useWorkspace()` — no store adapter, no core command. Ordering:
 * what is live now, then the commands that could change it, then the immutable evidence
 * (timeline, diff, logs) that makes the commands checkable afterwards.
 */

import * as React from 'react';
import { Rocket } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import type { BrainVersion, VersionId } from '@/core/types';
import { useWorkspace } from '@/lib/workspace/provider';
import { Commands } from './Commands';
import { CurrentState } from './CurrentState';
import { Explainers } from './Explainers';
import { HistoryPanel } from './HistoryPanel';
import { ManifestDiffPanel } from './ManifestDiffPanel';
import { VersionTimeline } from './VersionTimeline';
import { WorkspaceBoundary } from './WorkspaceBoundary';
import { PostureBadge, SeedingNotice, WorkspaceErrorNotice } from './atoms';
import { buildLineage, candidateVersionId } from './lib/model';

const EYEBROW = (
  <>
    <Rocket aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />
    Workspace
  </>
);

const TITLE = 'Deployments';
const DESCRIPTION =
  'What is live, what is attached, and the append-only record of how it got that way.';

export function DeploymentsScreen() {
  return (
    <WorkspaceBoundary>
      <DeploymentsWorkspace />
    </WorkspaceBoundary>
  );
}

function DeploymentsWorkspace() {
  const { status, data, actions, select, busy } = useWorkspace();

  // One instant for every relative timestamp on the screen, captured on mount. Passing
  // Date.now() per call would let two rows disagree about "now" within a single render.
  const [now, setNow] = React.useState(0);
  React.useEffect(() => {
    setNow(Date.now());
  }, [status.phase]);

  const [baseId, setBaseId] = React.useState<string>('');
  const [targetId, setTargetId] = React.useState<string>('');
  const [pendingRollback, setPendingRollback] = React.useState<BrainVersion | null>(null);

  const versions = data?.versions ?? [];
  const deployment = data?.deployment ?? null;

  // Default the comparison to "what is live vs what is attached", falling back to the newest
  // pair. Re-derived whenever the set of versions changes, but never fights a manual choice.
  React.useEffect(() => {
    if (!deployment || versions.length === 0) return;
    const known = new Set(versions.map((v) => String(v.id)));
    const attached = candidateVersionId(deployment);
    const newest = versions[versions.length - 1];
    if (!known.has(baseId)) {
      setBaseId(String(deployment.primaryVersionId));
    }
    if (!known.has(targetId)) {
      setTargetId(String(attached ?? newest.id));
    }
  }, [deployment, versions, baseId, targetId]);

  if (status.phase === 'error') {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title={TITLE} description={DESCRIPTION} />
        <WorkspaceErrorNotice message={status.message} />
      </>
    );
  }

  if (!data || deployment === null) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title={TITLE} description={DESCRIPTION} />
        {status.phase === 'seeding' ? (
          <div className="mb-5">
            <SeedingNotice detail={status.detail} />
          </div>
        ) : null}
        <LoadingShape />
      </>
    );
  }

  const lineage = buildLineage(versions, deployment, data.transitions);

  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description={DESCRIPTION}
        provenance="executed"
        provenanceDetail="Every row on this page is read from the immutable version, transition and audit tables in this browser."
        meta={<PostureBadge posture={deployment.posture} />}
      />

      <div className="flex flex-col gap-5">
        <CurrentState
          deployment={deployment}
          versions={versions}
          transitions={data.transitions}
          evalRuns={data.evalRuns}
          now={now}
        />

        <Explainers />

        <Commands
          data={data}
          actions={actions}
          select={select}
          busy={busy}
          now={now}
          pendingRollback={pendingRollback}
          onPendingRollbackChange={setPendingRollback}
        />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
          <VersionTimeline
            nodes={lineage}
            now={now}
            canRollback={select.can('deployment.rollback')}
            onCompare={(version) => {
              if (version.id === deployment.primaryVersionId) {
                setBaseId(String(version.id));
              } else {
                setBaseId(String(deployment.primaryVersionId));
                setTargetId(String(version.id));
              }
            }}
            onRollback={setPendingRollback}
          />
          <ManifestDiffPanel
            versions={versions}
            baseId={(baseId || null) as VersionId | null}
            targetId={(targetId || null) as VersionId | null}
            onBaseChange={setBaseId}
            onTargetChange={setTargetId}
          />
        </div>

        <HistoryPanel
          transitions={data.transitions}
          audit={data.audit}
          versions={versions}
        />
      </div>
    </>
  );
}

/**
 * The loading shape mirrors the real layout — one tall state card, one command block, then the
 * two-column timeline/diff row — so nothing jumps when the data arrives.
 */
function LoadingShape() {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      <Skeleton shape="block" className="h-64 w-full rounded-xl" />
      <Skeleton shape="block" className="h-40 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
        <Skeleton shape="block" className="h-80 w-full rounded-xl" />
        <Skeleton shape="block" className="h-80 w-full rounded-xl" />
      </div>
    </div>
  );
}
