'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';
import { CONTROL_BASE, Field, controlTone, describedBy, type FieldChrome } from './Field';

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    FieldChrome {
  containerClassName?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, containerClassName, label, hint, error, id, rows = 4, ...props },
  ref
) {
  const auto = React.useId();
  const areaId = id ?? auto;

  const control = (
    <textarea
      ref={ref}
      id={areaId}
      rows={rows}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(hint, error, `${areaId}-hint`, `${areaId}-error`)}
      className={cn(
        CONTROL_BASE,
        controlTone(Boolean(error)),
        'resize-y px-3 py-2 leading-relaxed',
        className
      )}
      {...props}
    />
  );

  if (!label && !hint && !error) return <div className={containerClassName}>{control}</div>;

  return (
    <Field
      htmlFor={areaId}
      hintId={`${areaId}-hint`}
      errorId={`${areaId}-error`}
      label={label}
      hint={hint}
      error={error}
      className={containerClassName}
    >
      {control}
    </Field>
  );
});
