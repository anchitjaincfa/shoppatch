import * as React from 'react';
import { cn } from '@/lib/cn';

export interface LogoMarkProps extends React.SVGProps<SVGSVGElement> {
  title?: string;
}

/**
 * The mark: a closed loop with a patch stitched into it — detect, fix, verify,
 * come back around. Pure SVG, inherits colour from the current text colour.
 */
export function LogoMark({ className, title, ...props }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      role={title ? 'img' : 'presentation'}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className={cn('size-6', className)}
      {...props}
    >
      <rect x="0.5" y="0.5" width="23" height="23" rx="6.5" className="fill-accent" />
      <path
        d="M17.2 9.1a6 6 0 1 0 .9 4.6"
        className="stroke-accent-ink"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M17.6 5.6v3.9h-3.9"
        className="stroke-accent-ink"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.1" className="fill-accent-ink" />
    </svg>
  );
}

export interface WordmarkProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Hide the text and keep only the mark (narrow rails). */
  markOnly?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function Wordmark({ className, markOnly, size = 'md', ...props }: WordmarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)} {...props}>
      <LogoMark
        className={cn(size === 'sm' ? 'size-5' : size === 'lg' ? 'size-7' : 'size-6')}
        title={markOnly ? 'ShopPatch' : undefined}
      />
      {markOnly ? null : (
        <span
          className={cn(
            'font-semibold tracking-tight text-ink',
            size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-lg' : 'text-[0.9375rem]'
          )}
        >
          ShopPatch
        </span>
      )}
    </span>
  );
}
