'use client';

/**
 * The landing screen. Three questions, in order: what is deployed, what is broken, what should
 * I do next.
 *
 * Every figure comes from `core/gaps/metrics.ts` via `buildOverview`. Nothing is computed in a
 * component, nothing is estimated, and the metrics that would need estimating — revenue at
 * risk, recovered sales, confidence — are absent by design rather than pending.
 */

import * as React from 'react';
import { Radar } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { ProvenanceNote } from '@/components/shell/ProvenanceBadge';
import { Skeleton } from '@/components/ui/Skeleton';
import { useWorkspace } from '@/lib/workspace/provider';
import { SeedingNotice, WorkspaceErrorNotice } from '@/features/deployments/atoms';
import { versionById } from '@/features/deployments/lib/model';
import { DeploymentStrip } from './DeploymentStrip';
import { GapTrend } from './GapTrend';
import { NeedsAttention } from './NeedsAttention';
import { RecentActivity } from './RecentActivity';
import { StatBand } from './StatBand';
import { WorkspaceBoundary } from './WorkspaceBoundary';
import { buildOverview } from './lib/view-model';

const EYEBROW = (
  <>
    <Radar aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />
    Workspace
  </>
);

const TITLE = 'Overview';
const DESCRIPTION = 'What the bot is failing at right now, and what is queued to fix it.';

export function OverviewScreen() {
  return (
    <WorkspaceBoundary>
      <OverviewWorkspace />
    </WorkspaceBoundary>
  );
}

function OverviewWorkspace() {
  const { status, data } = useWorkspace();

  // One instant for every relative timestamp on the screen. Captured after mount, so the
  // server render and the first client render agree (both show the loading shape).
  const [now, setNow] = React.useState(0);
  React.useEffect(() => {
    setNow(Date.now());
  }, [status.phase]);

  const model = React.useMemo(() => (data ? buildOverview(data) : null), [data]);

  if (status.phase === 'error') {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title={TITLE} description={DESCRIPTION} />
        <WorkspaceErrorNotice message={status.message} />
      </>
    );
  }

  if (!data || !model) {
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

  const liveVersion = versionById(data.versions, data.deployment.primaryVersionId);

  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description={DESCRIPTION}
        meta={
          <ProvenanceNote
            tier="scenario"
            detail="Every count on this page is executed arithmetic over that corpus — no figure here is estimated, projected or modelled."
          />
        }
      />

      <div className="flex flex-col gap-5">
        <DeploymentStrip deployment={data.deployment} version={liveVersion} now={now} />

        <StatBand model={model} />

        <NeedsAttention model={model} now={now} />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <GapTrend metrics={model.metrics} />
          <RecentActivity events={model.recentActivity} now={now} />
        </div>
      </div>
    </>
  );
}

/**
 * The loading shape mirrors the real layout — strip, six tiles, attention list, then the
 * chart/activity row — so the page does not jump when the workspace finishes opening.
 */
function LoadingShape() {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      <Skeleton shape="block" className="h-28 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} shape="block" className="h-[7.5rem] w-full rounded-xl" />
        ))}
      </div>
      <Skeleton shape="block" className="h-96 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Skeleton shape="block" className="h-80 w-full rounded-xl" />
        <Skeleton shape="block" className="h-80 w-full rounded-xl" />
      </div>
    </div>
  );
}
