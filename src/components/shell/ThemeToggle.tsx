'use client';

import * as React from 'react';
import { Moon, SunMedium } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Tooltip } from '@/components/ui/Tooltip';
import { applyTheme, readStoredTheme, systemTheme, type ThemeChoice } from './theme';

export interface ThemeToggleProps {
  className?: string;
}

/**
 * Two-state toggle. Until a choice is stored the page follows the OS; the first
 * click writes an explicit preference that wins in both directions from then on.
 */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const [theme, setTheme] = React.useState<ThemeChoice | null>(null);

  React.useEffect(() => {
    setTheme(readStoredTheme() ?? systemTheme());
  }, []);

  React.useEffect(() => {
    if (readStoredTheme()) return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setTheme(mql.matches ? 'dark' : 'light');
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const next: ThemeChoice | null = theme === null ? null : theme === 'dark' ? 'light' : 'dark';
  const label = next ? `Switch to ${next} theme` : 'Switch between light and dark theme';

  function toggle() {
    // Before the effect resolves, fall back to whatever the OS is showing.
    const target: ThemeChoice = next ?? (systemTheme() === 'dark' ? 'light' : 'dark');
    applyTheme(target);
    setTheme(target);
  }

  return (
    <Tooltip content={label} side="bottom">
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        className={cn(
          'inline-flex size-9 items-center justify-center rounded-md border border-line-strong bg-surface text-ink-muted shadow-xs',
          'transition-colors duration-150 hover:bg-surface-2 hover:text-ink',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          className
        )}
      >
        {/* Both icons render; the palette variables decide which is visible, so
            this is correct on the server, after hydration and after a toggle. */}
        <Moon aria-hidden="true" className="only-light size-4" />
        <SunMedium aria-hidden="true" className="only-dark size-4" />
      </button>
    </Tooltip>
  );
}
