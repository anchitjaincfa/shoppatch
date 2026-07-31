'use client';

/**
 * Four sentences that determine whether the rest of this screen can be trusted.
 *
 * They are on the page rather than in a tooltip because each one is a claim about what the
 * store actually does, and each one is checkable: the generation column in the transition log
 * shows the compare-and-swap, the timeline shows that rollback appends rather than deletes,
 * and `Conversation.assignedVersionId` shows the pinning.
 */

import * as React from 'react';
import { GitCommitVertical, MessagesSquare, ShieldCheck, Undo2 } from 'lucide-react';
import { SectionCard } from '@/components/shell/SectionCard';

const POINTS = [
  {
    icon: GitCommitVertical,
    title: 'Promotion is a compare-and-swap',
    body: 'A promotion names the generation it expects and only succeeds if the deployment is still on that generation, so if two people promote at the same moment exactly one wins and the other is told the world moved rather than quietly overwriting it.',
  },
  {
    icon: Undo2,
    title: 'Rollback moves forward, it does not rewrite',
    body: 'Rolling back writes a NEW transition pointing the primary at an earlier immutable version. Nothing is deleted, relabelled or edited — which is why the timeline can be read as proof rather than as a story someone maintained.',
  },
  {
    icon: MessagesSquare,
    title: 'Conversations pin their version at the start',
    body: 'A conversation records which version it opened against and stays on it, so a promotion changes NEW conversations only. Nobody is answered from two different brains mid-thread.',
  },
  {
    icon: ShieldCheck,
    title: 'The preflight you see is advisory',
    body: 'The checklist rendered before you promote is a client-side mirror. The authoritative one runs inside the promotion transaction, alongside the swap, so a fact revoked a millisecond later still blocks the promotion. The UI never grants permission.',
  },
] as const;

export function Explainers() {
  return (
    <SectionCard
      title="How shipping works here"
      description="Four properties the rest of this page depends on. Each one is visible in the data below, not just asserted."
      headingLevel="h2"
    >
      <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {POINTS.map((point) => {
          const Icon = point.icon;
          return (
            <li key={point.title} className="flex min-w-0 gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-subtle"
              >
                <Icon className="size-3.5" />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-[0.8125rem] font-semibold tracking-tight text-ink">
                  {point.title}
                </span>
                <span className="text-[0.8125rem] leading-relaxed text-ink-muted">
                  {point.body}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
