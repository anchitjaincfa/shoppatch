import * as React from 'react';
import { cn } from '@/lib/cn';

export interface KeyValueItem {
  /** Stable key; falls back to the label when omitted. */
  id?: string;
  label: React.ReactNode;
  value: React.ReactNode;
  /** Render the value in the mono face — hashes, ids, engine versions. */
  mono?: boolean;
  hint?: React.ReactNode;
}

export interface KeyValueListProps extends React.HTMLAttributes<HTMLDListElement> {
  items: KeyValueItem[];
  /** `rows` stacks label above value; `grid` puts them side by side. */
  layout?: 'rows' | 'grid';
  divided?: boolean;
  density?: 'compact' | 'default';
}

/**
 * Definition list for record metadata — version ids, hashes, actors, timestamps.
 * Uses a real <dl> so the label/value relationship survives screen readers.
 */
export const KeyValueList = React.forwardRef<HTMLDListElement, KeyValueListProps>(
  function KeyValueList(
    { className, items, layout = 'grid', divided = true, density = 'default', ...props },
    ref
  ) {
    const pad = density === 'compact' ? 'py-1.5' : 'py-2.5';
    return (
      <dl
        ref={ref}
        className={cn('min-w-0', divided && 'divide-y divide-line', className)}
        {...props}
      >
        {items.map((item, i) => (
          <div
            key={item.id ?? `${i}`}
            className={cn(
              'min-w-0',
              pad,
              layout === 'grid'
                ? 'flex flex-col gap-1 sm:grid sm:grid-cols-[minmax(8rem,14rem)_1fr] sm:items-baseline sm:gap-4'
                : 'flex flex-col gap-1',
              i === 0 && 'pt-0',
              i === items.length - 1 && 'pb-0'
            )}
          >
            <dt className="text-[0.8125rem] text-ink-muted">{item.label}</dt>
            <dd className="min-w-0">
              <div
                className={cn(
                  'min-w-0 break-words text-[0.8125rem] text-ink',
                  item.mono && 'font-mono text-xs'
                )}
              >
                {item.value}
              </div>
              {item.hint ? (
                <p className="mt-0.5 text-xs leading-relaxed text-ink-subtle">{item.hint}</p>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
);
