import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

/**
 * Button appearance lives in a plain module — no 'use client' — so server
 * components (the landing page, the capability matrix) can style a next/link
 * as a button without pulling the interactive component across the boundary.
 */
export const BUTTON_BASE =
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md border font-medium ' +
  'transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ' +
  'disabled:pointer-events-none disabled:opacity-50 active:translate-y-px';

export const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'border-transparent bg-accent text-accent-ink shadow-xs hover:bg-accent-hover disabled:shadow-none',
  secondary:
    'border-line-strong bg-surface text-ink shadow-xs hover:bg-surface-2 hover:border-line-strong',
  ghost: 'border-transparent bg-transparent text-ink-muted hover:bg-surface-2 hover:text-ink',
  danger: 'border-transparent bg-danger text-white shadow-xs hover:bg-danger-hover',
};

export const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-2.5 text-[0.8125rem]',
  md: 'h-9 px-3.5 text-sm',
  lg: 'h-11 px-5 text-[0.9375rem]',
  icon: 'h-9 w-9 p-0',
};

/** Class string for anchor-based buttons (e.g. next/link) that cannot be a <button>. */
export function buttonStyles(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string
): string {
  return cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className);
}
