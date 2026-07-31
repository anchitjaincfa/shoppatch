'use client';

import * as React from 'react';
import { CircleDashed, Cpu, Database, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Tooltip } from '@/components/ui/Tooltip';

/**
 * The three honesty tiers. ShopPatch's entire credibility rests on never
 * blurring them, so the vocabulary lives in exactly one place and every surface
 * that shows a number is expected to label it with one of these.
 */
export type ProvenanceTier = 'executed' | 'scenario' | 'planned';

export interface ProvenanceMeta {
  label: string;
  /** The full sentence shown in the tooltip. Do not paraphrase these. */
  explanation: string;
  icon: LucideIcon;
}

export const PROVENANCE: Record<ProvenanceTier, ProvenanceMeta> = {
  executed: {
    label: 'Executed',
    explanation: 'Computed live in your browser just now.',
    icon: Cpu,
  },
  scenario: {
    label: 'Scenario',
    explanation:
      'Scenario dataset. Realistic, synthetic, clearly labelled — not observed results.',
    icon: Database,
  },
  planned: {
    label: 'Planned',
    explanation: 'Designed, not built. Shown for architecture completeness.',
    icon: CircleDashed,
  },
};

const TIER_STYLE: Record<ProvenanceTier, string> = {
  executed: 'border-ok-line bg-ok-soft text-ok-ink hover:border-ok',
  scenario: 'border-warn-line bg-warn-soft text-warn-ink hover:border-warn',
  planned: 'border-neutral-line bg-neutral-soft text-neutral-ink hover:border-neutral',
};

export interface ProvenanceBadgeProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  tier: ProvenanceTier;
  size?: 'sm' | 'md';
  /** Icon only. The explanation is still reachable by hover and keyboard focus. */
  iconOnly?: boolean;
  /** Extra clause appended to the tooltip, e.g. which dataset or engine version. */
  detail?: React.ReactNode;
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right';
}

/**
 * Unmissable, not shouty: a small bordered pill with a tier-specific icon that
 * reveals the exact definition on hover *and* on keyboard focus. It is a real
 * <button> precisely so keyboard users can read the definition too.
 */
export const ProvenanceBadge = React.forwardRef<HTMLButtonElement, ProvenanceBadgeProps>(
  function ProvenanceBadge(
    { tier, size = 'sm', iconOnly, detail, tooltipSide = 'top', className, ...props },
    ref
  ) {
    const meta = PROVENANCE[tier];
    const Icon = meta.icon;

    return (
      <Tooltip
        side={tooltipSide}
        wide
        content={
          <span className="flex flex-col gap-1">
            <span className="font-semibold text-ink">{meta.label}</span>
            <span className="text-ink-muted">{meta.explanation}</span>
            {detail ? <span className="text-ink-subtle">{detail}</span> : null}
          </span>
        }
      >
        <button
          ref={ref}
          type="button"
          // A badge is informational: clicking must not navigate or mutate.
          onClick={(e) => e.preventDefault()}
          className={cn(
            'inline-flex shrink-0 cursor-help items-center gap-1.5 rounded-full border font-semibold uppercase tracking-[0.06em]',
            'transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
            size === 'sm' ? 'px-2 py-0.5 text-[0.625rem]' : 'px-2.5 py-1 text-[0.6875rem]',
            iconOnly && (size === 'sm' ? 'px-1 py-1' : 'px-1.5 py-1.5'),
            TIER_STYLE[tier],
            className
          )}
          {...props}
        >
          <Icon aria-hidden="true" className={size === 'sm' ? 'size-3' : 'size-3.5'} />
          {iconOnly ? (
            <span className="sr-only">{`${meta.label}: ${meta.explanation}`}</span>
          ) : (
            meta.label
          )}
        </button>
      </Tooltip>
    );
  }
);

/**
 * Block-level version for page headers and section intros, where the tier
 * deserves a full sentence rather than a pill.
 */
export function ProvenanceNote({
  tier,
  detail,
  className,
}: {
  tier: ProvenanceTier;
  detail?: React.ReactNode;
  className?: string;
}) {
  const meta = PROVENANCE[tier];
  const Icon = meta.icon;
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed',
        TIER_STYLE[tier],
        'hover:border-inherit',
        className
      )}
    >
      <Icon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      <span>
        <span className="font-semibold uppercase tracking-[0.06em]">{meta.label}</span>
        <span className="mx-1.5 opacity-40">·</span>
        <span>{meta.explanation}</span>
        {detail ? <span className="ml-1 opacity-80">{detail}</span> : null}
      </span>
    </p>
  );
}
