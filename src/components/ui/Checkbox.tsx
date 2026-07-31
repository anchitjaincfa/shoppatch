'use client';

import * as React from 'react';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  indeterminate?: boolean;
  containerClassName?: string;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { className, containerClassName, label, description, indeterminate, id, disabled, ...props },
  ref
) {
  const auto = React.useId();
  const boxId = id ?? auto;
  const inner = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (inner.current) inner.current.indeterminate = Boolean(indeterminate);
  }, [indeterminate]);

  return (
    <div className={cn('flex items-start gap-2.5', containerClassName)}>
      <span className="relative mt-px inline-flex size-[1.05rem] shrink-0 items-center justify-center">
        <input
          ref={(node) => {
            inner.current = node;
            if (typeof ref === 'function') ref(node);
            else if (ref) ref.current = node;
          }}
          id={boxId}
          type="checkbox"
          disabled={disabled}
          aria-describedby={description ? `${boxId}-desc` : undefined}
          className={cn(
            'peer size-full cursor-pointer appearance-none rounded-[0.3rem] border border-line-strong bg-surface shadow-xs',
            'transition-[background-color,border-color] duration-150',
            'checked:border-accent checked:bg-accent indeterminate:border-accent indeterminate:bg-accent',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
            'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-60',
            className
          )}
          {...props}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-accent-ink opacity-0 peer-checked:opacity-100 peer-indeterminate:opacity-100"
        >
          {indeterminate ? <Minus className="size-3" /> : <Check className="size-3" strokeWidth={3} />}
        </span>
      </span>
      {label || description ? (
        <span className="flex min-w-0 flex-col gap-0.5">
          {label ? (
            <label
              htmlFor={boxId}
              className={cn(
                'cursor-pointer text-[0.8125rem] font-medium leading-tight text-ink',
                disabled && 'cursor-not-allowed text-ink-subtle'
              )}
            >
              {label}
            </label>
          ) : null}
          {description ? (
            <span id={`${boxId}-desc`} className="text-xs leading-relaxed text-ink-subtle">
              {description}
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
});
