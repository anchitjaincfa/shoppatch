'use client';

import * as React from 'react';
import { ChevronDown, CircleDashed, CircleSlash, Info, ShieldAlert, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/cn';

export type TraceStatus = 'pass' | 'fail' | 'info' | 'skipped' | 'pending';

const STATUS: Record<
  TraceStatus,
  { Icon: React.ElementType; className: string; srLabel: string }
> = {
  pass: { Icon: ShieldCheck, className: 'text-ok', srLabel: 'Passed' },
  fail: { Icon: ShieldAlert, className: 'text-danger', srLabel: 'Failed' },
  info: { Icon: Info, className: 'text-ink-subtle', srLabel: 'Information' },
  skipped: { Icon: CircleSlash, className: 'text-ink-subtle', srLabel: 'Skipped' },
  pending: { Icon: CircleDashed, className: 'text-warn', srLabel: 'Pending' },
};

export interface TraceRowProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Step number or short code shown in the gutter, e.g. `3` or `R2`. */
  step?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  status?: TraceStatus;
  /** Right-hand slot: badges, durations, reason codes. */
  aside?: React.ReactNode;
  /** When supplied the row becomes a disclosure with an expandable region. */
  children?: React.ReactNode;
  defaultOpen?: boolean;
  /** Draw the vertical connector to the next row. */
  connector?: boolean;
}

/**
 * One line of a decision trace. Status is carried by an icon plus a
 * screen-reader label; colour only reinforces it.
 */
export const TraceRow = React.forwardRef<HTMLDivElement, TraceRowProps>(function TraceRow(
  {
    className,
    step,
    title,
    detail,
    status = 'info',
    aside,
    children,
    defaultOpen = false,
    connector,
    ...props
  },
  ref
) {
  const [open, setOpen] = React.useState(defaultOpen);
  const id = React.useId();
  const s = STATUS[status];
  const Icon = s.Icon;
  const expandable = Boolean(children);

  const head = (
    <>
      <span className="relative flex shrink-0 flex-col items-center">
        <span
          className={cn(
            'flex size-6 items-center justify-center rounded-full border border-line bg-surface',
            s.className
          )}
        >
          {step != null ? (
            <span className="tabular text-[0.625rem] font-semibold text-ink-muted">{step}</span>
          ) : (
            <Icon aria-hidden="true" className="size-3.5" />
          )}
        </span>
        {connector ? (
          <span aria-hidden="true" className="mt-1 w-px flex-1 bg-line" />
        ) : null}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="flex min-w-0 items-center gap-1.5">
          {step != null ? (
            <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', s.className)} />
          ) : null}
          <span className="truncate text-[0.8125rem] font-medium text-ink">{title}</span>
          <span className="sr-only">{`— ${s.srLabel}`}</span>
        </span>
        {detail ? (
          <span className="text-xs leading-relaxed text-ink-muted">{detail}</span>
        ) : null}
      </span>

      {aside ? <span className="flex shrink-0 items-center gap-2">{aside}</span> : null}
      {expandable ? (
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-ink-subtle transition-transform duration-200',
            open && 'rotate-180'
          )}
        />
      ) : null}
    </>
  );

  return (
    <div ref={ref} className={cn('min-w-0', className)} {...props}>
      {expandable ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={`${id}-region`}
          className="flex w-full min-w-0 items-start gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus"
        >
          {head}
        </button>
      ) : (
        <div className="flex min-w-0 items-start gap-3 px-2 py-2">{head}</div>
      )}

      {expandable ? (
        <div
          id={`${id}-region`}
          role="region"
          hidden={!open}
          className={cn('min-w-0 pb-2 pl-11 pr-2', open && 'animate-fade-in')}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
});
