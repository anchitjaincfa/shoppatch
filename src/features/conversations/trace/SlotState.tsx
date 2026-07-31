'use client';

import * as React from 'react';
import { ArrowRight, ListChecks } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { DecisionFrame } from '@/core/types';
import { Mono, TraceEmpty, TraceGroup } from './primitives';

/**
 * Slot state as a transition, not a snapshot: before → the updates that fired (each naming
 * the cue that matched) → after, plus what is still missing.
 *
 * Extraction is deterministic over a closed vocabulary, so every update can name the exact
 * token that produced it. That is what makes "it asked for your size" auditable rather than
 * anecdotal.
 */
export function SlotState({ frame }: { frame: DecisionFrame }) {
  const before = Object.entries(frame.slotsBefore);
  const after = Object.entries(frame.slotsAfter);
  const { slotUpdates, missingSlots, requiredSlots, askedSlot } = frame;

  const nothing =
    before.length === 0 && after.length === 0 && slotUpdates.length === 0 && requiredSlots.length === 0;

  return (
    <TraceGroup
      title="Slot state"
      icon={<ListChecks />}
      hint="What the bot knew before this turn, what it extracted from the message, and what it still needs."
      aside={
        askedSlot ? (
          <Badge variant="accent" dot>
            asked for {String(askedSlot)}
          </Badge>
        ) : null
      }
    >
      {nothing ? (
        <TraceEmpty>
          No playbook was active on this turn, so there were no slots to fill.
        </TraceEmpty>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.2fr)_auto_minmax(0,1fr)] md:items-stretch">
            <SlotColumn title="Before" entries={before} emptyNote="empty" />
            <Arrow />
            <div className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-line bg-surface px-3 py-2.5">
              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
                Updates
              </p>
              {slotUpdates.length === 0 ? (
                <p className="text-xs text-ink-subtle">no slot changed this turn</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {slotUpdates.map((u) => (
                    <li key={String(u.slot)} className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-1.5 text-xs">
                        <Mono>{String(u.slot)}</Mono>
                        <span className="text-ink-subtle">{u.from ?? '∅'}</span>
                        <ArrowRight aria-hidden="true" className="size-3 text-ink-subtle" />
                        <span className="font-medium text-ink">{u.to}</span>
                      </span>
                      <span className="text-[0.6875rem] text-ink-subtle">
                        matched cue <Mono>{u.matchedCue}</Mono>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Arrow />
            <SlotColumn title="After" entries={after} emptyNote="still empty" />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SlotChips label="Required" names={requiredSlots.map(String)} variant="outline" />
            <SlotChips label="Still missing" names={missingSlots.map(String)} variant="warn" />
          </div>
        </div>
      )}
    </TraceGroup>
  );
}

function Arrow() {
  return (
    <div aria-hidden="true" className="flex items-center justify-center text-ink-subtle">
      <ArrowRight className="size-4 rotate-90 md:rotate-0" />
    </div>
  );
}

function SlotColumn({
  title,
  entries,
  emptyNote,
}: {
  title: string;
  entries: [string, string][];
  emptyNote: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-line bg-surface-2 px-3 py-2.5">
      <p className="text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
        {title}
      </p>
      {entries.length === 0 ? (
        <p className="text-xs text-ink-subtle">{emptyNote}</p>
      ) : (
        <dl className="flex flex-col gap-1">
          {entries.map(([k, v]) => (
            <div key={k} className="flex min-w-0 items-baseline justify-between gap-2">
              <dt className="truncate font-mono text-[0.6875rem] text-ink-muted">{k}</dt>
              <dd className="truncate text-xs font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function SlotChips({
  label,
  names,
  variant,
}: {
  label: string;
  names: string[];
  variant: 'outline' | 'warn';
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-ink-subtle">
        {label}
      </span>
      {names.length === 0 ? (
        <span className="text-xs text-ink-subtle">none</span>
      ) : (
        names.map((n) => (
          <Badge key={n} variant={variant}>
            {n}
          </Badge>
        ))
      )}
    </div>
  );
}
