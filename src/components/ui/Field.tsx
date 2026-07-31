import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface FieldChrome {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
}

export interface FieldProps extends FieldChrome {
  htmlFor: string;
  hintId: string;
  errorId: string;
  className?: string;
  children: React.ReactNode;
}

/** Shared label / hint / error scaffolding so every control is described the same way. */
export function Field({
  htmlFor,
  hintId,
  errorId,
  label,
  hint,
  error,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label ? (
        <label htmlFor={htmlFor} className="text-[0.8125rem] font-medium text-ink">
          {label}
        </label>
      ) : null}
      {children}
      {hint && !error ? (
        <p id={hintId} className="text-xs leading-relaxed text-ink-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-xs leading-relaxed text-danger-ink">
          <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

export const CONTROL_BASE =
  'w-full rounded-md border bg-surface text-sm text-ink shadow-xs placeholder:text-ink-subtle ' +
  'transition-[border-color,box-shadow] duration-150 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus ' +
  'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-subtle';

export function controlTone(hasError?: boolean): string {
  return hasError ? 'border-danger-line' : 'border-line-strong hover:border-neutral-line';
}

export function describedBy(
  hint: React.ReactNode,
  error: React.ReactNode,
  hintId: string,
  errorId: string
): string | undefined {
  const ids = [error ? errorId : null, hint && !error ? hintId : null].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}
