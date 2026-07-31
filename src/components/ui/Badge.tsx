import * as React from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'neutral' | 'accent' | 'ok' | 'danger' | 'warn' | 'outline';

/**
 * Honesty tiers, shared vocabulary across the whole product.
 * `executed` = computed live · `scenario` = labelled synthetic · `planned` = not built.
 */
export type BadgeTone = 'executed' | 'scenario' | 'planned';

const VARIANTS: Record<BadgeVariant, string> = {
  neutral: 'border-neutral-line bg-neutral-soft text-neutral-ink',
  accent: 'border-accent-line bg-accent-soft text-accent-soft-ink',
  ok: 'border-ok-line bg-ok-soft text-ok-ink',
  danger: 'border-danger-line bg-danger-soft text-danger-ink',
  warn: 'border-warn-line bg-warn-soft text-warn-ink',
  outline: 'border-line-strong bg-transparent text-ink-muted',
};

const TONE_TO_VARIANT: Record<BadgeTone, BadgeVariant> = {
  executed: 'ok',
  scenario: 'warn',
  planned: 'neutral',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** Honesty tier shorthand — wins over `variant` when both are supplied. */
  tone?: BadgeTone;
  size?: 'sm' | 'md';
  icon?: React.ReactNode;
  /** Renders a small dot. Never the sole carrier of meaning — always keep the label. */
  dot?: boolean;
  uppercase?: boolean;
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { className, variant = 'neutral', tone, size = 'sm', icon, dot, uppercase, children, ...props },
  ref
) {
  const resolved = tone ? TONE_TO_VARIANT[tone] : variant;
  return (
    <span
      ref={ref}
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-[0.6875rem]' : 'px-2.5 py-1 text-xs',
        uppercase && 'font-semibold uppercase tracking-[0.06em]',
        VARIANTS[resolved],
        className
      )}
      {...props}
    >
      {dot ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" /> : null}
      {icon ? (
        <span aria-hidden="true" className="shrink-0 [&>svg]:size-3.5">
          {icon}
        </span>
      ) : null}
      <span className="truncate">{children}</span>
    </span>
  );
});
