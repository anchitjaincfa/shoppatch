'use client';

/**
 * One conversation, end to end.
 *
 * Deliberately not a modal: the decision trace already opens in a drawer, and stacking two
 * focus traps is a keyboard trap dressed up as depth. So the corpus table swaps for this view
 * and swaps back, and the single overlay on the screen is the inspector.
 */

import * as React from 'react';
import { ArrowLeft, MessagesSquare, Pin, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/shell/SectionCard';
import { KeyValueList } from '@/components/shell/KeyValueList';
import type { BrainVersion, Message } from '@/core/types';
import { MessageList } from './MessageList';
import type { TurnContext } from '../lib/turns';
import type { ConversationSummary } from '../lib/derive';
import { SOURCE_LABEL } from '../lib/derive';
import { OUTCOME_LABEL, OUTCOME_TONE, fmtDateTime } from '../lib/labels';
import { Mono } from '../trace/primitives';

export interface TranscriptViewProps {
  summary: ConversationSummary;
  messages: Message[];
  turns: Map<string, TurnContext>;
  /** The immutable version this conversation was pinned to at start. */
  version: BrainVersion | null;
  /** True when the deployed primary has moved on since this conversation started. */
  drifted: boolean;
  onBack: () => void;
  onOpenTrace: (ctx: TurnContext) => void;
}

export function TranscriptView({
  summary,
  messages,
  turns,
  version,
  drifted,
  onBack,
  onOpenTrace,
}: TranscriptViewProps) {
  const { conversation } = summary;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" leadingIcon={<ArrowLeft />} onClick={onBack}>
          Back to the corpus
        </Button>
        <p className="min-w-0 text-xs text-ink-subtle">
          Filters are preserved — going back returns you to the same list.
        </p>
      </div>

      <SectionCard
        title={<span className="truncate">“{summary.opener}”</span>}
        description={`${summary.messageCount} messages · ${summary.botTurns} bot turn${summary.botTurns === 1 ? '' : 's'} · started ${fmtDateTime(summary.startedAt)}`}
        icon={<MessagesSquare />}
        provenance={summary.tier}
        provenanceDetail={
          summary.tier === 'executed'
            ? 'Created here and executed by the runtime in your browser.'
            : 'Seeded script, replayed through the same runtime at bootstrap.'
        }
        actions={
          summary.finalOutcome ? (
            <Badge variant={OUTCOME_TONE[summary.finalOutcome]} dot>
              {OUTCOME_LABEL[summary.finalOutcome]}
            </Badge>
          ) : null
        }
      >
        <KeyValueList
          density="compact"
          items={[
            {
              id: 'external',
              label: 'Conversation',
              value: conversation.externalId,
              mono: true,
            },
            {
              id: 'source',
              label: 'Origin',
              value: SOURCE_LABEL[conversation.source],
              hint:
                conversation.dataOrigin === 'scenario_seed'
                  ? 'Labelled scenario corpus — a realistic script, not an observed customer.'
                  : 'Live: this happened in your browser during this session.',
            },
            {
              id: 'version',
              label: 'Pinned brain version',
              mono: true,
              value: String(conversation.assignedVersionId),
              hint: version
                ? `${version.label} · manifest ${String(version.manifestHash).slice(0, 12)}…`
                : 'That version is no longer in the snapshot.',
            },
            ...(drifted
              ? [
                  {
                    id: 'drift',
                    label: 'Version drift',
                    value: (
                      <span className="flex items-center gap-2">
                        <Pin aria-hidden="true" className="size-3.5 text-warn" />
                        The deployed version has moved on since this conversation started.
                      </span>
                    ),
                    hint: 'Conversations never swap versions mid-flight, so this transcript still reflects the version it began on.',
                  },
                ]
              : []),
            ...(summary.gaps.length > 0
              ? [
                  {
                    id: 'gaps',
                    label: 'Coverage gaps',
                    value: (
                      <span className="flex flex-wrap items-center gap-2">
                        <TriangleAlert aria-hidden="true" className="size-3.5 text-warn" />
                        {summary.gaps.length} recorded
                        {summary.gaps.map((g) => (
                          <Mono key={String(g.id)}>{g.reasonCode}</Mono>
                        ))}
                      </span>
                    ),
                    hint: 'A GapEvent is evidence of demand. It never carries a proposed answer.',
                  },
                ]
              : []),
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Transcript"
        description="Every bot turn carries its verdict inline. Open the decision trace on any of them to see the frame the runtime actually recorded."
        icon={<MessagesSquare />}
        flush
      >
        <div className="px-4 py-4 sm:px-5">
          <MessageList messages={messages} turns={turns} onOpenTrace={onOpenTrace} />
        </div>
      </SectionCard>
    </div>
  );
}
