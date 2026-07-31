'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { CONTROL_BASE, Field, controlTone, describedBy, type FieldChrome } from './Field';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'>,
    FieldChrome {
  options?: SelectOption[];
  selectSize?: 'sm' | 'md';
  placeholder?: string;
  containerClassName?: string;
}

/**
 * A native <select> in custom chrome. Native is deliberate: it is keyboard and
 * screen-reader correct everywhere, and on mobile it uses the platform picker.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    className,
    containerClassName,
    label,
    hint,
    error,
    options,
    selectSize = 'md',
    placeholder,
    id,
    children,
    ...props
  },
  ref
) {
  const auto = React.useId();
  const selectId = id ?? auto;

  const control = (
    <div className="relative flex items-center">
      <select
        ref={ref}
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint, error, `${selectId}-hint`, `${selectId}-error`)}
        className={cn(
          CONTROL_BASE,
          controlTone(Boolean(error)),
          'cursor-pointer appearance-none pr-9',
          selectSize === 'sm' ? 'h-8 pl-2.5' : 'h-9 pl-3',
          className
        )}
        {...props}
      >
        {placeholder ? (
          <option value="" disabled>
            {placeholder}
          </option>
        ) : null}
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 size-4 text-ink-subtle"
      />
    </div>
  );

  if (!label && !hint && !error) return <div className={containerClassName}>{control}</div>;

  return (
    <Field
      htmlFor={selectId}
      hintId={`${selectId}-hint`}
      errorId={`${selectId}-error`}
      label={label}
      hint={hint}
      error={error}
      className={containerClassName}
    >
      {control}
    </Field>
  );
});
