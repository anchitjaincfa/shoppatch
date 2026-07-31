import * as React from 'react';
import { cn } from '@/lib/cn';

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons or links. */
  action?: React.ReactNode;
  /** Small print under the action — e.g. what will happen next. */
  footnote?: React.ReactNode;
  size?: 'sm' | 'md';
  /** Draw a dashed placeholder outline instead of a solid card edge. */
  bordered?: boolean;
}

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(function EmptyState(
  { className, icon, title, description, action, footnote, size = 'md', bordered = true, ...props },
  ref
) {
  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-xl text-center',
        bordered && 'border border-dashed border-line-strong bg-surface-2/40',
        size === 'sm' ? 'px-5 py-8' : 'px-6 py-14',
        className
      )}
      {...props}
    >
      {icon ? (
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink-subtle shadow-xs [&>svg]:size-[1.15rem]"
        >
          {icon}
        </span>
      ) : null}
      <div className="flex max-w-md flex-col gap-1.5">
        <p className="text-sm font-semibold text-ink">{title}</p>
        {description ? (
          <p className="text-sm leading-relaxed text-ink-muted">{description}</p>
        ) : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div> : null}
      {footnote ? <p className="max-w-md text-xs text-ink-subtle">{footnote}</p> : null}
    </div>
  );
});
