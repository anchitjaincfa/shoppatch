'use client';

import * as React from 'react';
import { ArrowRight, MessagesSquare, ShieldCheck, Slash } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * The rule, in plain language, on the screen. It is a feature, not a disclaimer — so it
 * reads as an explanation of how the product works rather than as legal cover.
 */
export function ProvenanceRule({ className }: { className?: string }) {
  return (
    <section
      aria-labelledby="provenance-rule-heading"
      className={cn(
        'overflow-hidden rounded-xl border border-accent-line bg-accent-soft/50',
        className
      )}
    >
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:px-5">
        <h2
          id="provenance-rule-heading"
          className="flex items-center gap-2 text-[0.8125rem] font-semibold text-ink"
        >
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-accent" />
          Shoppers tell us what to answer. Only you can tell us the answer.
        </h2>
        <p className="max-w-3xl text-[0.8125rem] leading-relaxed text-ink-muted">
          A customer asking the same question fourteen times proves there is a{' '}
          <strong className="font-semibold text-ink">gap</strong>. It never proves what belongs
          in the gap — someone can ask for a policy until a naive assistant agrees, and even an
          honest “you shipped to Canada last year” is a claim, not a record. So the editor is
          split: evidence on the left is read-only and fills nothing, and every value on the
          right has to name where it came from.
        </p>

        <ol className="flex flex-col gap-2 text-[0.8125rem] sm:flex-row sm:items-stretch sm:gap-2">
          <RuleStep
            icon={<MessagesSquare aria-hidden="true" className="size-3.5" />}
            label="Shopper chat"
            detail="Establishes demand"
          />
          <RuleArrow />
          <RuleStep
            icon={<ShieldCheck aria-hidden="true" className="size-3.5" />}
            label="You authorize a fact"
            detail="Value + where it came from"
            emphasis
          />
          <RuleArrow />
          <RuleStep
            icon={<Slash aria-hidden="true" className="size-3.5" />}
            label="Reviewed copy composes the sentence"
            detail="You never write the prose"
          />
        </ol>

        <p className="text-xs leading-relaxed text-ink-subtle">
          If nobody knows the answer yet, say so. Choosing{' '}
          <strong className="font-medium text-ink-muted">“I don’t know yet”</strong> opens a
          policy task and the bot keeps abstaining — that is a finished, correct outcome, and
          nothing on this screen will push you past it.
        </p>
      </div>
    </section>
  );
}

function RuleStep({
  icon,
  label,
  detail,
  emphasis,
}: {
  icon: React.ReactNode;
  label: string;
  detail: string;
  emphasis?: boolean;
}) {
  return (
    <li
      className={cn(
        'flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg border px-3 py-2',
        emphasis
          ? 'border-accent-line bg-surface shadow-xs'
          : 'border-line bg-surface/70'
      )}
    >
      <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink">
        <span aria-hidden="true" className="shrink-0 text-ink-subtle">
          {icon}
        </span>
        {label}
      </span>
      <span className="text-xs text-ink-subtle">{detail}</span>
    </li>
  );
}

function RuleArrow() {
  return (
    <li aria-hidden="true" className="hidden shrink-0 items-center text-ink-subtle sm:flex">
      <ArrowRight className="size-3.5" />
    </li>
  );
}
