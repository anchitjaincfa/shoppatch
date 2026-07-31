'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bot, Headset, ScanSearch, TriangleAlert, User } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { Message } from '@/core/types';
import { OUTCOME_LABEL, OUTCOME_TONE, REASON_LABEL, reasonTone } from '../lib/labels';
import { clusterHref } from '../lib/derive';
import type { TurnContext } from '../lib/turns';
import { Mono } from '../trace/primitives';

export type { TurnContext };

export interface MessageListProps {
  messages: Message[];
  /** Bot message id → everything needed to explain that turn. */
  turns: Map<string, TurnContext>;
  onOpenTrace: (ctx: TurnContext) => void;
  /** Rendered after the last message — the optimistic pending pair in the playground. */
  trailing?: React.ReactNode;
  className?: string;
}

/**
 * The transcript itself. Every bot turn carries its verdict inline and a way into the full
 * DecisionFrame, because "why did it say that" should never be more than one click from the
 * sentence that prompted the question.
 */
export function MessageList({
  messages,
  turns,
  onOpenTrace,
  trailing,
  className,
}: MessageListProps) {
  return (
    <ol className={cn('flex min-w-0 flex-col gap-4', className)}>
      {messages.map((message) => {
        const ctx = message.role === 'bot' ? turns.get(String(message.id)) ?? null : null;
        return (
          <li key={String(message.id)} className="min-w-0">
            <Bubble message={message} ctx={ctx} onOpenTrace={onOpenTrace} />
          </li>
        );
      })}
      {trailing ? <li className="min-w-0">{trailing}</li> : null}
    </ol>
  );
}

const ROLE_META = {
  shopper: { Icon: User, label: 'Shopper' },
  bot: { Icon: Bot, label: 'Bot' },
  agent: { Icon: Headset, label: 'Agent' },
} as const;

function Bubble({
  message,
  ctx,
  onOpenTrace,
}: {
  message: Message;
  ctx: TurnContext | null;
  onOpenTrace: (ctx: TurnContext) => void;
}) {
  const meta = ROLE_META[message.role];
  const Icon = meta.Icon;
  const isShopper = message.role === 'shopper';

  return (
    <article
      className={cn(
        'flex min-w-0 gap-2.5',
        isShopper ? 'flex-row' : 'flex-row'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border',
          isShopper
            ? 'border-line bg-surface-2 text-ink-subtle'
            : 'border-accent-line bg-accent-soft text-accent-soft-ink'
        )}
      >
        <Icon className="size-3.5" />
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
          {meta.label}
        </p>
        <div
          className={cn(
            'min-w-0 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed',
            isShopper ? 'border-line bg-surface-2 text-ink' : 'border-line bg-surface text-ink'
          )}
        >
          <p className="min-w-0 break-words">{message.text}</p>
        </div>

        {ctx ? <TurnFooter ctx={ctx} onOpenTrace={onOpenTrace} /> : null}
      </div>
    </article>
  );
}

function TurnFooter({
  ctx,
  onOpenTrace,
}: {
  ctx: TurnContext;
  onOpenTrace: (ctx: TurnContext) => void;
}) {
  const frame = ctx.run.frame;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Badge variant={OUTCOME_TONE[frame.outcome]} dot>
          {OUTCOME_LABEL[frame.outcome]}
        </Badge>
        <Badge variant={reasonTone(frame.reasonCode)}>{REASON_LABEL[frame.reasonCode]}</Badge>
        <Mono>{frame.reasonCode}</Mono>
        <Button
          size="sm"
          variant="ghost"
          leadingIcon={<ScanSearch />}
          onClick={() => onOpenTrace(ctx)}
        >
          Decision trace
        </Button>
      </div>

      {ctx.gap ? (
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-warn-line bg-warn-soft px-2.5 py-1.5 text-[0.6875rem] leading-relaxed text-ink-muted">
          <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0 text-warn" />
          <span className="font-semibold text-ink">Coverage gap recorded.</span>
          {ctx.cluster ? (
            <Link
              href={clusterHref(ctx.cluster.id)}
              className="font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
            >
              Joins “{ctx.cluster.label}” — {ctx.cluster.memberGapIds.length} similar questions →
            </Link>
          ) : (
            <span>Not clustered yet — it will join a cluster on the next analysis run.</span>
          )}
        </p>
      ) : null}
    </div>
  );
}
