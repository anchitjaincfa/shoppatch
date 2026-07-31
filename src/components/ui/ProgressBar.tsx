import * as React from 'react';
import { cn } from '@/lib/cn';

export type ProgressTone = 'accent' | 'ok' | 'danger' | 'warn' | 'neutral';

const FILL: Record<ProgressTone, string> = {
  accent: 'bg-accent',
  ok: 'bg-ok',
  danger: 'bg-danger',
  warn: 'bg-warn',
  neutral: 'bg-neutral',
};

export interface ProgressBarProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Current value, clamped to [0, max]. */
  value: number;
  max?: number;
  tone?: ProgressTone;
  label?: React.ReactNode;
  /** Text on the right of the label row — e.g. "18 / 20 passed". */
  valueLabel?: React.ReactNode;
  size?: 'sm' | 'md';
  /** Rendered instead of a determinate bar when work has no known length. */
  indeterminate?: boolean;
}

export const ProgressBar = React.forwardRef<HTMLDivElement, ProgressBarProps>(function ProgressBar(
  {
    className,
    value,
    max = 100,
    tone = 'accent',
    label,
    valueLabel,
    size = 'md',
    indeterminate,
    ...props
  },
  ref
) {
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const pct = (clamped / safeMax) * 100;

  return (
    <div ref={ref} className={cn('flex w-full min-w-0 flex-col gap-1.5', className)} {...props}>
      {label || valueLabel ? (
        <div className="flex items-baseline justify-between gap-3">
          {label ? <span className="text-xs font-medium text-ink-muted">{label}</span> : null}
          {valueLabel ? (
            <span className="tabular text-xs text-ink-subtle">{valueLabel}</span>
          ) : null}
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={indeterminate ? undefined : 0}
        aria-valuemax={indeterminate ? undefined : safeMax}
        aria-valuenow={indeterminate ? undefined : clamped}
        aria-valuetext={
          indeterminate ? 'In progress' : `${clamped} of ${safeMax}`
        }
        className={cn(
          'w-full overflow-hidden rounded-full bg-surface-3',
          size === 'sm' ? 'h-1' : 'h-1.5'
        )}
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-500 ease-out',
            FILL[tone],
            indeterminate && 'w-1/3 animate-shimmer'
          )}
          style={indeterminate ? undefined : { width: `${pct}%` }}
        />
      </div>
    </div>
  );
});
