'use client';

import * as React from 'react';
import { Bot, MessageSquarePlus, Pin, SendHorizonal, Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SectionCard } from '@/components/shell/SectionCard';
import type { WorkspaceContextValue } from '@/lib/workspace/contract';
import type { Conversation, ConversationId } from '@/core/types';
import { MessageList } from '../transcript/MessageList';
import type { TurnContext } from '../lib/turns';
import { buildTurnContexts } from '../lib/turns';
import { KIND_LABEL, STARTERS } from '../lib/starters';
import { Mono } from '../trace/primitives';

export interface PlaygroundProps {
  ctx: WorkspaceContextValue;
  onOpenTrace: (ctx: TurnContext) => void;
  onOpenInExplorer: (id: ConversationId) => void;
}

/**
 * The live playground.
 *
 * The runtime executes for real on every send — there is no LLM and no scripted branch, so
 * replies are instant and deterministic. Chips and the free-text box go down exactly the same
 * path; a demo that only accepts canned buttons proves nothing, so the box is the point and
 * the chips are just a fast way in.
 */
export function Playground({ ctx, onOpenTrace, onOpenInExplorer }: PlaygroundProps) {
  const { data, actions, select, busy } = ctx;
  const [activeId, setActiveId] = React.useState<ConversationId | null>(null);
  const [input, setInput] = React.useState('');
  const [pending, setPending] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<{ code: string; message: string } | null>(null);
  const logRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const conversation: Conversation | null = React.useMemo(() => {
    if (!data || !activeId) return null;
    return data.conversations.find((c) => String(c.id) === String(activeId)) ?? null;
  }, [data, activeId]);

  const messages = React.useMemo(
    () => (activeId ? select.conversationMessages(activeId) : []),
    [select, activeId]
  );

  const runs = React.useMemo(
    () => (activeId ? select.runsForConversation(activeId) : []),
    [select, activeId]
  );

  const turns = React.useMemo(
    () => (data ? buildTurnContexts({ snapshot: data, runs, messages }) : new Map()),
    [data, runs, messages]
  ) as Map<string, TurnContext>;

  // Deployed version vs the version this chat is pinned to. Promotion affects NEW
  // conversations only, so the difference has to be visible rather than surprising.
  const deployedVersion = data ? select.versionById(data.deployment.primaryVersionId) : null;
  const pinnedVersion = conversation ? select.versionById(conversation.assignedVersionId) : null;
  const drifted =
    conversation !== null &&
    data !== null &&
    String(conversation.assignedVersionId) !== String(data.deployment.primaryVersionId);

  React.useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, pending]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    setPending(trimmed);
    setInput('');

    try {
      let conversationId = activeId;
      if (!conversationId) {
        const started = await actions.startConversation();
        if (!started.ok) {
          setError({ code: started.code, message: started.message });
          setInput(trimmed);
          return;
        }
        conversationId = started.value.id;
        setActiveId(conversationId);
      }

      const result = await actions.sendChat({ conversationId, text: trimmed });
      if (!result.ok) {
        setError({ code: result.code, message: result.message });
        setInput(trimmed);
      }
    } finally {
      setPending(null);
      setSending(false);
      inputRef.current?.focus();
    }
  }

  function newChat() {
    setActiveId(null);
    setError(null);
    setInput('');
    inputRef.current?.focus();
  }

  const canSend = Boolean(data) && !sending && !busy;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* ── the pin ─────────────────────────────────────────────────────── */}
      <div
        className={cn(
          'flex min-w-0 flex-col gap-2 rounded-lg border px-3.5 py-3',
          drifted ? 'border-warn-line bg-warn-soft' : 'border-line bg-surface-2'
        )}
      >
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] font-medium text-ink">
          <Pin aria-hidden="true" className="size-3.5 shrink-0 text-ink-subtle" />
          {conversation ? (
            <>
              This chat is pinned to
              <Badge variant="accent">{pinnedVersion?.label ?? 'the version it started on'}</Badge>
              <Mono>{String(conversation.assignedVersionId)}</Mono>
            </>
          ) : (
            <>
              A new chat will pin to the deployed version
              <Badge variant="accent">{deployedVersion?.label ?? 'current'}</Badge>
              {data ? <Mono>{String(data.deployment.primaryVersionId)}</Mono> : null}
            </>
          )}
        </p>
        <p className="text-xs leading-relaxed text-ink-muted">
          {drifted ? (
            <>
              The deployed version has moved on to{' '}
              <span className="font-medium text-ink">{deployedVersion?.label ?? 'a newer version'}</span>{' '}
              since this chat started. A conversation never swaps versions mid-flight — so
              &ldquo;ask it again after the fix&rdquo; means{' '}
              <span className="font-medium text-ink">starting a new chat</span>, not repeating
              yourself in this one.
            </>
          ) : (
            <>
              Conversations pin their brain version at start. Promotion affects new
              conversations only, so a fix never rewrites an in-flight chat.
            </>
          )}
        </p>
        {drifted ? (
          <div>
            <Button size="sm" variant="secondary" leadingIcon={<MessageSquarePlus />} onClick={newChat}>
              Start a new chat on {deployedVersion?.label ?? 'the deployed version'}
            </Button>
          </div>
        ) : null}
      </div>

      <SectionCard
        title="Live chat with the Northwind Supply bot"
        description="Executed by the deterministic runtime in your browser. No model, no network, no scripted answers."
        provenance="executed"
        provenanceDetail="Every reply below is produced by the same runtime the eval suite runs against."
        icon={<Bot />}
        actions={
          <div className="flex items-center gap-2">
            {conversation ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onOpenInExplorer(conversation.id)}
              >
                Open in explorer
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<MessageSquarePlus />}
              onClick={newChat}
              disabled={!conversation && messages.length === 0}
            >
              New chat
            </Button>
          </div>
        }
        flush
      >
        <div
          ref={logRef}
          className="scrollbar-thin h-[22rem] overflow-y-auto px-4 py-4 sm:h-[26rem] sm:px-5"
          aria-live="polite"
          aria-busy={sending}
        >
          {messages.length === 0 && !pending ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <Sparkles aria-hidden="true" className="size-5 text-ink-subtle" />
              <p className="text-sm font-medium text-ink">Ask it anything a shopper would.</p>
              <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
                Pick a starter below or type your own. Paraphrases work — retrieval is BM25 over
                the article corpus, not a lookup table of the questions we chose to demo.
              </p>
            </div>
          ) : (
            <MessageList
              messages={messages}
              turns={turns}
              onOpenTrace={onOpenTrace}
              trailing={pending ? <PendingTurn text={pending} /> : null}
            />
          )}
        </div>

        <form
          className="flex min-w-0 items-start gap-2 border-t border-line bg-surface-2/50 px-4 py-3 sm:px-5"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <Input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a shopper question…"
            aria-label="Message the bot"
            containerClassName="min-w-0 flex-1"
            disabled={!canSend}
            autoComplete="off"
          />
          <Button
            type="submit"
            leadingIcon={<SendHorizonal />}
            loading={sending}
            disabled={!canSend || input.trim().length === 0}
          >
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
      </SectionCard>

      {error ? (
        <Alert tone="danger" title={`Send failed · ${error.code}`} onDismiss={() => setError(null)}>
          {error.message} Your message was put back in the box — nothing was silently retried.
        </Alert>
      ) : null}

      {/* ── starters ────────────────────────────────────────────────────── */}
      <SectionCard
        title="Starter questions"
        description="Four different behaviours, on purpose: one it answers, one it refuses, one it escalates, and one it abstains on because no merchant fact authorizes an answer."
        icon={<Sparkles />}
      >
        <div className="flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button
              key={s.text}
              type="button"
              disabled={!canSend}
              onClick={() => void send(s.text)}
              className={cn(
                'group flex max-w-full flex-col items-start gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-left',
                'transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:shadow-sm',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                'disabled:cursor-not-allowed disabled:opacity-60'
              )}
            >
              {/* w-full + min-w-0 is what lets `truncate` actually engage at 320px — without
                  it the label sizes to its content and gets clipped by the card instead. */}
              <span className="flex w-full min-w-0 items-center gap-2">
                <span className="min-w-0 truncate text-[0.8125rem] font-medium text-ink">
                  &ldquo;{s.text}&rdquo;
                </span>
                <Badge
                  className="shrink-0"
                  variant={
                    s.kind === 'abstains'
                      ? 'warn'
                      : s.kind === 'refuses'
                        ? 'danger'
                        : s.kind === 'escalates'
                          ? 'neutral'
                          : 'ok'
                  }
                >
                  {KIND_LABEL[s.kind]}
                </Badge>
              </span>
              <span className="max-w-[24rem] text-xs leading-relaxed text-ink-muted">
                {s.watch}
              </span>
            </button>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

/**
 * Optimistic pair. The bot placeholder is exactly the height of a one-line reply, so the
 * transcript does not jump when the real message lands.
 */
function PendingTurn({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-4 pt-4">
      <article className="flex min-w-0 gap-2.5">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            Shopper
          </p>
          <div className="min-w-0 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
            <p className="min-w-0 break-words">{text}</p>
          </div>
        </div>
      </article>
      <article className="flex min-w-0 gap-2.5">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-accent-line bg-accent-soft"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            Bot
          </p>
          <div className="min-w-0 rounded-xl border border-line bg-surface px-3.5 py-2.5">
            <span className="sr-only">Deciding…</span>
            <span aria-hidden="true" className="flex h-[1.375rem] items-center gap-1.5">
              <span className="size-1.5 animate-pulse rounded-full bg-ink-subtle" />
              <span className="size-1.5 animate-pulse rounded-full bg-ink-subtle [animation-delay:120ms]" />
              <span className="size-1.5 animate-pulse rounded-full bg-ink-subtle [animation-delay:240ms]" />
            </span>
          </div>
        </div>
      </article>
    </div>
  );
}
