import * as React from 'react';
import { cn } from '@/lib/cn';

/**
 * Wraps a table in its own horizontal scroll region so a wide table never
 * makes the *page* scroll sideways. Give it a max-height to activate the
 * sticky header.
 */
export const TableScroll = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function TableScroll({ className, children, ...props }, ref) {
    return (
      <div
        ref={ref}
        className={cn(
          'scrollbar-thin relative w-full max-w-full overflow-x-auto overflow-y-auto overscroll-x-contain rounded-lg border border-line bg-surface',
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  /** Adds a hairline between every row. */
  divided?: boolean;
  density?: 'compact' | 'default';
}

export const Table = React.forwardRef<HTMLTableElement, TableProps>(function Table(
  { className, divided = true, density = 'default', ...props },
  ref
) {
  return (
    <table
      ref={ref}
      data-density={density}
      className={cn(
        'w-full min-w-full border-collapse text-left text-sm',
        divided && '[&_tbody_tr]:border-t [&_tbody_tr]:border-line',
        className
      )}
      {...props}
    />
  );
});

export interface TableHeadProps extends React.HTMLAttributes<HTMLTableSectionElement> {
  sticky?: boolean;
}

export const TableHead = React.forwardRef<HTMLTableSectionElement, TableHeadProps>(
  function TableHead({ className, sticky = true, ...props }, ref) {
    return (
      <thead
        ref={ref}
        className={cn(
          'bg-surface-2 text-ink-muted',
          sticky && 'sticky top-0 z-10 shadow-[inset_0_-1px_0_0_var(--line)]',
          className
        )}
        {...props}
      />
    );
  }
);

export const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(function TableBody({ className, ...props }, ref) {
  return <tbody ref={ref} className={cn('divide-line', className)} {...props} />;
});

export interface TableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  selected?: boolean;
  interactive?: boolean;
}

export const TableRow = React.forwardRef<HTMLTableRowElement, TableRowProps>(function TableRow(
  { className, selected, interactive, ...props },
  ref
) {
  return (
    <tr
      ref={ref}
      aria-selected={selected || undefined}
      className={cn(
        'transition-colors duration-100',
        interactive && 'cursor-pointer hover:bg-surface-2',
        selected && 'bg-accent-soft',
        className
      )}
      {...props}
    />
  );
});

export interface TableHeaderCellProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  numeric?: boolean;
}

export const TableHeaderCell = React.forwardRef<HTMLTableCellElement, TableHeaderCellProps>(
  function TableHeaderCell({ className, numeric, scope = 'col', ...props }, ref) {
    return (
      <th
        ref={ref}
        scope={scope}
        className={cn(
          'whitespace-nowrap px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted',
          numeric && 'text-right',
          className
        )}
        {...props}
      />
    );
  }
);

export interface TableCellProps extends React.TdHTMLAttributes<HTMLTableCellElement> {
  numeric?: boolean;
  /** Keeps long identifiers on one line inside the scroll region. */
  nowrap?: boolean;
}

export const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(function TableCell(
  { className, numeric, nowrap, ...props },
  ref
) {
  return (
    <td
      ref={ref}
      className={cn(
        'px-4 py-3 align-middle text-sm text-ink',
        numeric && 'tabular text-right',
        nowrap && 'whitespace-nowrap',
        className
      )}
      {...props}
    />
  );
});

export const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(function TableCaption({ className, ...props }, ref) {
  return (
    <caption
      ref={ref}
      className={cn('px-4 py-2 text-left text-xs text-ink-subtle', className)}
      {...props}
    />
  );
});
