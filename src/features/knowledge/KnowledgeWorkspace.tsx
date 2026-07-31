'use client';

/**
 * The Knowledge surface: five tabs over one derived model, not five destinations.
 *
 * Facts, sources, articles, catalog and copy are the same object viewed from different angles —
 * an article is only meaningful next to the facts it binds, and a fact is only meaningful next
 * to the articles that need it. Splitting them across routes would make the join invisible,
 * which is the exact join that conflict detection and revocation impact are computed over.
 *
 * Revocation is the one mutation on this screen. It runs through `actions.revokeFact`, and the
 * consequence is shown BEFORE the confirm — because revoking a fact a deployed article requires
 * makes the bot start abstaining on that topic immediately, and that is correct behaviour to
 * understand rather than an error to avoid.
 */

import * as React from 'react';
import {
  BookMarked,
  FileStack,
  Library,
  ShieldCheck,
  ShoppingBasket,
  TextQuote,
  TriangleAlert,
} from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { StatTile } from '@/components/ui/StatTile';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { PageHeader } from '@/components/shell/PageHeader';
import { useWorkspace } from '@/lib/workspace/provider';
import type { PolicyFact, Scenario } from '@/core/types';
import { StatusGate } from './StatusGate';
import { ArticlesTab } from './components/ArticlesTab';
import { CatalogTab } from './components/CatalogTab';
import { CopyTab } from './components/CopyTab';
import { FactsTab } from './components/FactsTab';
import { RevokeFactDialog } from './components/RevokeFactDialog';
import { SourcesTab } from './components/SourcesTab';
import { buildKnowledgeModel, buildRevocationImpact } from './lib/derive';
import { formatDateTime } from './lib/format';

type TabValue = 'facts' | 'sources' | 'articles' | 'catalog' | 'copy';

export function KnowledgeWorkspace() {
  const ctx = useWorkspace();
  const { status, data, select, actions, busy, lastError, clearError } = ctx;

  const [tab, setTab] = React.useState<TabValue>('facts');
  const [pendingRevoke, setPendingRevoke] = React.useState<PolicyFact | null>(null);
  const [revokeError, setRevokeError] = React.useState<string | null>(null);

  const deployedVersion = data ? select.versionById(data.deployment.primaryVersionId) : null;

  const model = React.useMemo(() => {
    if (!data) return null;
    return buildKnowledgeModel(
      data,
      deployedVersion ? deployedVersion.manifest : null,
      deployedVersion
        ? {
            id: String(deployedVersion.id),
            label: deployedVersion.label,
            manifestHash: String(deployedVersion.manifestHash),
          }
        : null
    );
  }, [data, deployedVersion]);

  /** The frozen suite's scenarios — the questions revocation would make unanswerable. */
  const scenarios = React.useMemo<Scenario[]>(() => {
    if (!data) return [];
    const suite = data.suites[0];
    const current = suite
      ? data.suiteVersions.find((v) => String(v.id) === String(suite.currentVersionId))
      : undefined;
    const fallback = data.suiteVersions[data.suiteVersions.length - 1];
    return (current ?? fallback)?.scenarios ?? [];
  }, [data]);

  const impact = React.useMemo(
    () =>
      pendingRevoke && model
        ? buildRevocationImpact({ fact: pendingRevoke, model, scenarios })
        : null,
    [pendingRevoke, model, scenarios]
  );

  const canRevoke = select.can('fact.attest');

  async function confirmRevoke() {
    if (!pendingRevoke) return;
    setRevokeError(null);
    const result = await actions.revokeFact(String(pendingRevoke.id));
    if (result.ok) setPendingRevoke(null);
    else setRevokeError(`${result.code} — ${result.message}`);
  }

  if (status.phase !== 'ready' || !data || !model) {
    return (
      <>
        <Header />
        <StatusGate status={status} />
      </>
    );
  }

  return (
    <>
      <Header
        meta={
          <div className="flex w-full flex-col gap-4">
            <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile
                size="sm"
                label="Fact keys"
                value={model.counts.factKeys}
                unit={`${model.counts.liveFacts} resolvable now`}
                icon={<ShieldCheck />}
              />
              <StatTile
                size="sm"
                label="Revisions on record"
                value={model.counts.revisions}
                hint="Insert-only, so this is the history, not a reconstruction."
              />
              <StatTile
                size="sm"
                label="Conflicts"
                value={model.counts.conflicts}
                hint="Contradictions in the ledger or against the deployed version."
                icon={<TriangleAlert />}
              />
              <StatTile
                size="sm"
                label="Articles abstaining"
                value={model.counts.unanswerableArticles}
                unit={`of ${model.counts.articles}`}
                hint="Deployed, but a fact they bind does not resolve."
              />
            </div>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-subtle">
              <span>
                Resolved as of{' '}
                <span className="font-medium text-ink-muted">{formatDateTime(model.asOf)}</span> —
                the newest timestamp in the corpus, printed rather than assumed.
              </span>
              <Badge variant="outline">
                revocation overlay generation {model.overlay.generation}
              </Badge>
              {model.versionLabel ? (
                <Badge variant="accent">deployed: {model.versionLabel}</Badge>
              ) : null}
            </p>
          </div>
        }
      />

      {lastError ? (
        <Alert
          tone="danger"
          title={`Last operation failed · ${lastError.code}`}
          onDismiss={clearError}
          className="mb-6"
        >
          {lastError.message}
        </Alert>
      ) : null}

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabValue)}>
        <TabsList aria-label="Knowledge views">
          <TabsTrigger value="facts" icon={<ShieldCheck />} count={model.counts.factKeys}>
            Policy facts
          </TabsTrigger>
          <TabsTrigger value="sources" icon={<FileStack />} count={model.counts.sources}>
            Sources
          </TabsTrigger>
          <TabsTrigger value="articles" icon={<BookMarked />} count={model.counts.articles}>
            Articles
          </TabsTrigger>
          <TabsTrigger value="catalog" icon={<ShoppingBasket />} count={model.counts.products}>
            Catalog
          </TabsTrigger>
          <TabsTrigger value="copy" icon={<TextQuote />} count={model.counts.copyBlocks}>
            Approved copy
          </TabsTrigger>
        </TabsList>

        <TabsContent value="facts">
          <FactsTab
            model={model}
            onRevoke={(fact) => {
              setRevokeError(null);
              setPendingRevoke(fact);
            }}
            canRevoke={canRevoke}
            busy={busy}
          />
        </TabsContent>

        <TabsContent value="sources">
          <SourcesTab model={model} />
        </TabsContent>

        <TabsContent value="articles">
          <ArticlesTab model={model} />
        </TabsContent>

        <TabsContent value="catalog">
          <CatalogTab model={model} />
        </TabsContent>

        <TabsContent value="copy">
          <CopyTab model={model} />
        </TabsContent>
      </Tabs>

      <RevokeFactDialog
        impact={impact}
        open={pendingRevoke !== null}
        onClose={() => {
          setPendingRevoke(null);
          setRevokeError(null);
        }}
        onConfirm={() => void confirmRevoke()}
        busy={busy}
        permitted={canRevoke}
        error={revokeError}
      />
    </>
  );
}

function Header({ meta }: { meta?: React.ReactNode }) {
  return (
    <PageHeader
      eyebrow={
        <>
          <Library aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />
          Workspace
        </>
      }
      title="Knowledge"
      description="Everything the bot is authorized to say, and the authority behind each of it: attested policy facts, their sources, the articles compiled from them, the pinned catalog, and the only literal text in the system."
      provenance="executed"
      provenanceDetail="Every row is derived from the local ledger and the deployed brain version, live."
      meta={meta}
    />
  );
}
