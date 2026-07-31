import * as React from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/cn';

export type StatDirection = 'up' | 'down' | 'flat';
/** How to read a direction — improvement is not always "up". */
export type StatIntent = 'positive' | 'negative' | 'neutral';

const DIR_ICON: Record<StatDirection, React.ElementType> = {
  up: ArrowUpRight,
  down: ArrowDownRight,
  flat: ArrowRight,
};

const INTENT_CLASS: Record<StatIntent, string> = {
  positive: 'text-ok-ink',
  negative: 'text-danger-ink',
  neutral: 'text-ink-muted',
};

export interface StatTileProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Small unit or qualifier printed after the value, e.g. "of 42". */
  unit?: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  delta?: {
    direction: StatDirection;
    label: string;
    intent?: StatIntent;
  };
  /** Provenance badge or similar — pinned top-right. */
  aside?: React.ReactNode;
  size?: 'sm' | 'md';
}

export const StatTile = React.forwardRef<HTMLDivElement, StatTileProps>(function StatTile(
  { className, label, value, unit, hint, icon, delta, aside, size = 'md', ...props },
  ref
) {
  const DeltaIcon = delta ? DIR_ICON[delta.direction] : null;
  return (
    <div
      ref={ref}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-surface shadow-xs',
        size === 'sm' ? 'p-3.5' : 'p-4',
        className
      )}
      {...props}
    >
      <div className="flex items-start gap-2">
        {icon ? (
          <span aria-hidden="true" className="mt-px shrink-0 text-ink-subtle [&>svg]:size-4">
            {icon}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
          {label}
        </span>
        {aside ? <span className="shrink-0">{aside}</span> : null}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={cn(
            'tabular font-semibold tracking-tight text-ink',
            size === 'sm' ? 'text-xl' : 'text-2xl'
          )}
        >
          {value}
        </span>
        {unit ? <span className="text-sm text-ink-subtle">{unit}</span> : null}
        {delta && DeltaIcon ? (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 text-xs font-medium',
              INTENT_CLASS[delta.intent ?? 'neutral']
            )}
          >
            <DeltaIcon aria-hidden="true" className="size-3.5" />
            {delta.label}
          </span>
        ) : null}
      </div>

      {hint ? <p className="text-xs leading-relaxed text-ink-subtle">{hint}</p> : null}
    </div>
  );
});
