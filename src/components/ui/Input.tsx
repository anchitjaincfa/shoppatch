'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';
import { CONTROL_BASE, Field, controlTone, describedBy, type FieldChrome } from './Field';

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>,
    FieldChrome {
  inputSize?: 'sm' | 'md';
  leadingIcon?: React.ReactNode;
  trailingSlot?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    className,
    containerClassName,
    label,
    hint,
    error,
    inputSize = 'md',
    leadingIcon,
    trailingSlot,
    id,
    ...props
  },
  ref
) {
  const auto = React.useId();
  const inputId = id ?? auto;

  const control = (
    <div className="relative flex items-center">
      {leadingIcon ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 text-ink-subtle [&>svg]:size-4"
        >
          {leadingIcon}
        </span>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint, error, `${inputId}-hint`, `${inputId}-error`)}
        className={cn(
          CONTROL_BASE,
          controlTone(Boolean(error)),
          inputSize === 'sm' ? 'h-8 px-2.5' : 'h-9 px-3',
          leadingIcon && (inputSize === 'sm' ? 'pl-8' : 'pl-9'),
          trailingSlot && 'pr-9',
          className
        )}
        {...props}
      />
      {trailingSlot ? (
        <span className="absolute right-2 flex items-center text-ink-subtle [&>svg]:size-4">
          {trailingSlot}
        </span>
      ) : null}
    </div>
  );

  if (!label && !hint && !error) return <div className={containerClassName}>{control}</div>;

  return (
    <Field
      htmlFor={inputId}
      hintId={`${inputId}-hint`}
      errorId={`${inputId}-error`}
      label={label}
      hint={hint}
      error={error}
      className={containerClassName}
    >
      {control}
    </Field>
  );
});
