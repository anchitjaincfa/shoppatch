'use client';

/**
 * The Conversations surface.
 *
 * Three things, in the order a sceptic needs them:
 *
 *  1. A LIVE PLAYGROUND that executes the real runtime on whatever you type. Chips are a fast
 *     way in, not the only way in — the composer takes free text down the identical path, and
 *     an unscripted paraphrase either works or it does not, in front of you.
 *  2. The TRANSCRIPT CORPUS, filterable by outcome, reason code, gap and escalation, with the
 *     scenario/executed distinction read off the record rather than guessed.
 *  3. The DECISION TRACE INSPECTOR, which is the whole argument: the actual DecisionFrame,
 *     including the retrieval scores, the fact that failed to resolve, and every character of
 *     the reply attributed to the thing that authorized it.
 */

import * as React from 'react';
import { Bot, MessagesSquare, ScanSearch, TriangleAlert } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { StatTile } from '@/components/ui/StatTile';
import { PageHeader } from '@/components/shell/PageHeader';
import { useWorkspace } from '@/lib/workspace/provider';
import type { ConversationId } from '@/core/types';
import { StatusGate } from './StatusGate';
import { Playground } from './playground/Playground';
import { TranscriptExplorer } from './transcript/TranscriptExplorer';
import { TranscriptView } from './transcript/TranscriptView';
import { DecisionTraceDrawer } from './trace/DecisionTraceDrawer';
import { buildTurnContexts, type TurnContext } from './lib/turns';
import { manifestLens } from './lib/manifest';
import {
  DEFAULT_FILTERS,
  buildSummaries,
  clusterForGap,
  type ExplorerFilters,
} from './lib/derive';

const CORPUS_ANCHOR = 'transcript-corpus';

interface TraceTarget {
  ctx: TurnContext;
  conversationId: ConversationId;
}

export function ConversationsWorkspace() {
  const ctx = useWorkspace();
  const { status, data, select, lastError, clearError } = ctx;

  const [filters, setFilters] = React.useState<ExplorerFilters>(DEFAULT_FILTERS);
  const [openId, setOpenId] = React.useState<ConversationId | null>(null);
  const [trace, setTrace] = React.useState<TraceTarget | null>(null);

  const summaries = React.useMemo(
    () => (data ? buildSummaries(data, select.conversationMessages) : []),
    [data, select]
  );

  const clusterFor = React.useCallback(
    (gapId: string) => (data ? clusterForGap(data, gapId) : null),
    [data]
  );

  // ── the open transcript ──────────────────────────────────────────────────
  const openSummary = React.useMemo(
    () => (openId ? summaries.find((s) => String(s.conversation.id) === String(openId)) ?? null : null),
    [summaries, openId]
  );

  const openMessages = React.useMemo(
    () => (openId ? select.conversationMessages(openId) : []),
    [select, openId]
  );

  const openTurns = React.useMemo(() => {
    if (!data || !openSummary) return new Map<string, TurnContext>();
    return buildTurnContexts({
      snapshot: data,
      runs: openSummary.runs,
      messages: openMessages,
    });
  }, [data, openSummary, openMessages]);

  // ── the trace being inspected ────────────────────────────────────────────
  const traceConversation = React.useMemo(() => {
    if (!data || !trace) return null;
    return (
      data.conversations.find((c) => String(c.id) === String(trace.conversationId)) ?? null
    );
  }, [data, trace]);

  const traceLens = React.useMemo(
    () =>
      manifestLens(
        trace ? select.versionById(trace.ctx.run.snapshot.versionId) : null
      ),
    [select, trace]
  );

  const openTrace = React.useCallback((turn: TurnContext, conversationId: ConversationId) => {
    setTrace({ ctx: turn, conversationId });
  }, []);

  const jumpToCorpus = React.useCallback((id: ConversationId) => {
    setOpenId(id);
    if (typeof document !== 'undefined') {
      document.getElementById(CORPUS_ANCHOR)?.scrollIntoView({ block: 'start' });
    }
  }, []);

  // ── header counters ──────────────────────────────────────────────────────
  const stats = React.useMemo(() => {
    const executed = summaries.filter((s) => s.tier === 'executed').length;
    return {
      total: summaries.length,
      executed,
      gaps: data?.gaps.length ?? 0,
      abstained: summaries.filter((s) => s.abstained).length,
      escalated: summaries.filter((s) => s.escalated).length,
    };
  }, [summaries, data]);

  if (status.phase !== 'ready' || !data) {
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
          <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile
              size="sm"
              label="Conversations"
              value={stats.total}
              unit={stats.executed > 0 ? `${stats.executed} executed here` : 'all seeded'}
              icon={<MessagesSquare />}
            />
            <StatTile
              size="sm"
              label="Coverage gaps"
              value={stats.gaps}
              hint="Turns where nothing authorized an answer."
              icon={<TriangleAlert />}
            />
            <StatTile
              size="sm"
              label="Abstained"
              value={stats.abstained}
              hint="Conversations with at least one abstention."
            />
            <StatTile
              size="sm"
              label="Escalated"
              value={stats.escalated}
              hint="Handed to a human by an explicit trigger."
            />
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

      <div className="flex min-w-0 flex-col gap-8">
        <section aria-labelledby="playground-heading" className="flex min-w-0 flex-col gap-3">
          <SectionHeading
            id="playground-heading"
            icon={<Bot aria-hidden="true" className="size-4 text-ink-subtle" />}
            title="Live playground"
            blurb="Type anything. The deterministic runtime decides for real — instantly, because there is no model in the loop."
          />
          <Playground
            ctx={ctx}
            onOpenTrace={(turn) => {
              const conversationId = turn.run.conversationId;
              openTrace(turn, conversationId);
            }}
            onOpenInExplorer={jumpToCorpus}
          />
        </section>

        <section
          id={CORPUS_ANCHOR}
          aria-labelledby="corpus-heading"
          className="flex min-w-0 scroll-mt-20 flex-col gap-3"
        >
          <SectionHeading
            id="corpus-heading"
            icon={<ScanSearch aria-hidden="true" className="size-4 text-ink-subtle" />}
            title="Transcript explorer"
            blurb="The whole corpus, including anything you just ran. Click a row for the transcript, and any bot turn for its decision trace."
          />

          {openSummary ? (
            <TranscriptView
              summary={openSummary}
              messages={openMessages}
              turns={openTurns}
              version={select.versionById(openSummary.conversation.assignedVersionId)}
              drifted={
                String(openSummary.conversation.assignedVersionId) !==
                String(data.deployment.primaryVersionId)
              }
              onBack={() => setOpenId(null)}
              onOpenTrace={(turn) => openTrace(turn, openSummary.conversation.id)}
            />
          ) : (
            <TranscriptExplorer
              summaries={summaries}
              filters={filters}
              onFiltersChange={setFilters}
              onOpen={setOpenId}
              clusterFor={clusterFor}
            />
          )}
        </section>
      </div>

      <DecisionTraceDrawer
        open={trace !== null}
        onClose={() => setTrace(null)}
        run={trace?.ctx.run ?? null}
        conversation={traceConversation}
        shopperText={trace?.ctx.shopperText ?? null}
        lens={traceLens}
        gap={trace?.ctx.gap ?? null}
        cluster={trace?.ctx.cluster ?? null}
        turnNumber={trace?.ctx.turnNumber ?? 1}
      />
    </>
  );
}

function Header({ meta }: { meta?: React.ReactNode }) {
  return (
    <PageHeader
      eyebrow={
        <>
          <MessagesSquare aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />
          Workspace
        </>
      }
      title="Conversations"
      description="Replayed scenario transcripts with the decision trace behind every reply — and a playground that executes the same runtime on anything you type."
      provenance="executed"
      provenanceDetail="Every reply and every frame on this page was produced by the deterministic runtime in your browser."
      meta={meta}
    />
  );
}

function SectionHeading({
  id,
  icon,
  title,
  blurb,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  blurb: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h2 id={id} className="flex items-center gap-2 text-base font-semibold tracking-tight text-ink">
        {icon}
        {title}
      </h2>
      <p className="text-[0.8125rem] leading-relaxed text-ink-muted">{blurb}</p>
    </div>
  );
}
