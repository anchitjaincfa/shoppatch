'use client';

import * as React from 'react';
import { CircleDot, GitPullRequest, Layers, Pencil } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRegion, SkeletonText } from '@/components/ui/Skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { useWorkspace } from '@/lib/workspace/provider';
import { WorkspaceBoundary } from '@/lib/workspace/boundary';
import type {
  AuthoritativeProvenance,
  ClusterId,
  FactKey,
  FactValue,
  OpResult,
  PatchId,
} from '@/core/types';
import { ClusterList } from './ClusterList';
import { OpFeedback, type OpFailure } from './OpFeedback';
import { PatchEditor } from './PatchEditor';
import { PolicyTasks } from './PolicyTasks';
import { ProvenanceRule } from './ProvenanceRule';
import {
  approvalSigningCurrentState,
  buildClusterRows,
  evalSignsRevision,
  unknownFactKeys,
  type ClusterFilter,
} from './model';

const EYEBROW = (
  <>
    <GitPullRequest aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />
    Workspace
  </>
);

/**
 * `WorkspaceBoundary` is a no-op under `(workspace)/layout.tsx`, which already provides the
 * workspace; it only mounts one if this surface is ever rendered outside that tree. Two
 * providers would mean two engines bootstrapping the same IndexedDB database at once.
 */
export function PatchesSurface() {
  return (
    <WorkspaceBoundary>
      <PatchesWorkspace />
    </WorkspaceBoundary>
  );
}

type TabKey = 'queue' | 'editor' | 'tasks';

function PatchesWorkspace() {
  // `lastError` is deliberately not read: this surface renders the OpResult of the operation
  // it actually issued, so it can offer the right conflict actions for that operation rather
  // than a generic banner. `clearError` still runs on dismiss so the shared state agrees.
  const { status, data, actions, select, busy, clearError } = useWorkspace();

  const [tab, setTab] = React.useState<TabKey>('queue');
  const [filter, setFilter] = React.useState<ClusterFilter>('open');
  const [selectedPatchId, setSelectedPatchId] = React.useState<PatchId | null>(null);
  const [failure, setFailure] = React.useState<OpFailure | null>(null);
  const [pendingClusterId, setPendingClusterId] = React.useState<ClusterId | null>(null);

  if (status.phase !== 'ready' || !data) {
    return (
      <>
        <PageHeader
          eyebrow={EYEBROW}
          title="Patches"
          description="Repeated questions the bot could not answer, and the authorized facts that would fix them."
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

  const rows = buildClusterRows(data.clusters, select.gapsForCluster, data.patches);
  const patch = selectedPatchId
    ? (data.patches.find((p) => p.id === selectedPatchId) ?? null)
    : null;
  const openClusters = data.clusters.filter((c) => c.status === 'open').length;
  const openTasks = data.policyTasks.filter((t) => t.status === 'open').length;
  const awaitingFacts = data.patches.filter((p) => unknownFactKeys(p).length > 0).length;
  const approvedCount = data.patches.filter((p) => {
    const run = select.latestEvalForPatch(p.id);
    const candidate = p.candidateVersionId ? select.versionById(p.candidateVersionId) : null;
    return (
      approvalSigningCurrentState(p, candidate, run, data.approvals[String(p.id)] ?? []) !== null
    );
  }).length;
  const testedCount = data.patches.filter((p) =>
    evalSignsRevision(p, select.latestEvalForPatch(p.id))
  ).length;

  function openPatch(id: PatchId) {
    setSelectedPatchId(id);
    setTab('editor');
  }

  /** Renders the outcome of one operation. A refusal is data, so it is stored, not thrown. */
  function record(result: OpResult<unknown>): boolean {
    if (result.ok) {
      setFailure(null);
      return true;
    }
    setFailure({ code: result.code, message: result.message });
    return false;
  }

  async function onDraft(clusterId: ClusterId) {
    setPendingClusterId(clusterId);
    const result = await actions.draftPatch(clusterId);
    setPendingClusterId(null);
    if (record(result) && result.ok) openPatch(result.value.id);
  }

  async function onDismiss(clusterId: ClusterId) {
    record(await actions.dismissCluster(clusterId));
  }

  const editorHandlers = patch
    ? {
        onProvide: async (
          key: FactKey,
          value: FactValue,
          provenance: AuthoritativeProvenance
        ) => record(await actions.provideFact({ patchId: patch.id, key, value, provenance })),
        onUnknown: async (key: FactKey) =>
          record(await actions.markFactUnknown({ patchId: patch.id, key })),
        onCompile: async () => record(await actions.compileCandidate(patch.id)),
        onRunEval: async () => record(await actions.runEval(patch.id)),
        onApprove: async (comment: string) => {
          const run = select.latestEvalForPatch(patch.id);
          if (!run) {
            setFailure({
              code: 'precondition_failed',
              message: 'There is no test run to bind this approval to.',
            });
            return false;
          }
          return record(
            await actions.approvePatch({ patchId: patch.id, evalRunId: run.id, comment })
          );
        },
      }
    : null;

  const cluster = patch ? (data.clusters.find((c) => c.id === patch.clusterId) ?? null) : null;
  const baseVersion = patch ? select.versionById(patch.baseVersionId) : null;
  const candidate =
    patch && patch.candidateVersionId ? select.versionById(patch.candidateVersionId) : null;

  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Patches"
        description="Repeated questions the bot could not answer, and the authorized facts that would fix them."
        provenance="executed"
        provenanceDetail="Clusters, patches and approvals read from this workspace's local store."
        meta={
          <>
            <Badge variant="accent">{openClusters} open clusters</Badge>
            <Badge variant="outline">{data.patches.length} patches</Badge>
            {/* Neutral, like every other count here. A patch stopped on an unknown fact is
                not a problem the merchant is being asked to fix. */}
            {awaitingFacts > 0 ? (
              <Badge variant="outline">{awaitingFacts} awaiting facts</Badge>
            ) : null}
            <Badge variant="outline">{testedCount} tested</Badge>
            <Badge variant={approvedCount > 0 ? 'ok' : 'outline'}>{approvedCount} approved</Badge>
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <ProvenanceRule />

        <OpFeedback
          failure={failure}
          onDismiss={() => {
            setFailure(null);
            clearError();
          }}
          conflict={{
            onReread: () => {
              // Every operation re-reads the store, failures included — so the snapshot on
              // screen is already the one that won. Clearing the banner reveals it.
              setFailure(null);
              clearError();
              if (selectedPatchId && !data.patches.some((p) => p.id === selectedPatchId)) {
                setSelectedPatchId(null);
                setTab('queue');
              }
            },
            onRebase: cluster
              ? () => {
                  setFailure(null);
                  clearError();
                  void onDraft(cluster.id);
                }
              : undefined,
            rebaseDisabled: busy,
            onAbandon: () => {
              setFailure(null);
              clearError();
              setSelectedPatchId(null);
              setTab('queue');
            },
          }}
        />

        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
          <TabsList aria-label="Patches views">
            <TabsTrigger value="queue" icon={<Layers />} count={rows.length}>
              Clusters
            </TabsTrigger>
            <TabsTrigger value="editor" icon={<Pencil />} disabled={!patch}>
              {patch ? 'Patch editor' : 'Patch editor — pick a cluster'}
            </TabsTrigger>
            <TabsTrigger value="tasks" icon={<CircleDot />} count={openTasks}>
              Policy tasks
            </TabsTrigger>
          </TabsList>

          <TabsContent value="queue">
            <ClusterList
              rows={rows}
              filter={filter}
              onFilterChange={setFilter}
              onDraft={(id) => void onDraft(id)}
              onDismiss={(id) => void onDismiss(id)}
              onOpenPatch={openPatch}
              busy={busy}
              canDraft={select.can('patch.draft')}
              pendingClusterId={pendingClusterId}
            />
          </TabsContent>

          <TabsContent value="editor">
            {patch && editorHandlers ? (
              <PatchEditor
                patch={patch}
                cluster={cluster}
                gaps={select.gapsForCluster(patch.clusterId)}
                bot={data.bot}
                baseVersion={baseVersion}
                candidate={candidate}
                templates={baseVersion?.manifest.templates ?? []}
                template={
                  baseVersion?.manifest.templates.find(
                    (t) => t.id === patch.proposedArticle.templateId
                  ) ?? null
                }
                copy={baseVersion?.manifest.copy ?? []}
                sources={data.sources}
                tasks={data.policyTasks.filter((t) => t.raisedByPatchId === patch.id)}
                evalRun={select.latestEvalForPatch(patch.id)}
                approvals={data.approvals[String(patch.id)] ?? []}
                preflight={select.preflightForPatch(patch.id)}
                actorId={String(data.actor.id)}
                busy={busy}
                can={{
                  attest: select.can('fact.attest'),
                  compile: select.can('patch.draft'),
                  evaluate: select.can('eval.run'),
                  approve: select.can('patch.approve'),
                }}
                onProvide={editorHandlers.onProvide}
                onUnknown={editorHandlers.onUnknown}
                onCompile={editorHandlers.onCompile}
                onRunEval={editorHandlers.onRunEval}
                onApprove={editorHandlers.onApprove}
                onBack={() => setTab('queue')}
              />
            ) : (
              <EmptyState
                icon={<GitPullRequest />}
                title="No patch open"
                description="Draft one from a cluster, or open an existing patch from the cluster list."
                footnote="A patch carries evidence and the fact keys it needs. It never carries a proposed answer."
              />
            )}
          </TabsContent>

          <TabsContent value="tasks">
            <PolicyTasks
              tasks={data.policyTasks}
              patches={data.patches}
              clusters={data.clusters}
              onOpenPatch={openPatch}
            />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
