'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Grid3x3, Settings2, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Drawer } from '@/components/ui/Drawer';
import { ProvenanceBadge } from './ProvenanceBadge';
import { TopBar, type TopBarProps } from './TopBar';
import { Wordmark } from './Wordmark';
import { NAV, SECONDARY_NAV } from './nav';

export interface AppShellProps extends Pick<TopBarProps, 'onResetDemo' | 'resetting'> {
  children: React.ReactNode;
}

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Workspace chrome. Six primary destinations, in loop order, on the left; the
 * settings menu and the capability matrix are pushed to the bottom and styled
 * down, because they are reference surfaces rather than places you work.
 */
export function AppShell({ children, onResetDemo, resetting }: AppShellProps) {
  const pathname = usePathname() ?? '';
  const [navOpen, setNavOpen] = React.useState(false);

  // Any navigation closes the mobile sheet.
  React.useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-dvh w-full bg-canvas">
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-md focus:border focus:border-line-strong focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow-md"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface lg:flex xl:w-64">
        <SidebarContent pathname={pathname} />
      </aside>

      {/* Mobile sheet */}
      <Drawer
        open={navOpen}
        onClose={() => setNavOpen(false)}
        side="left"
        width="sm"
        title={<Wordmark />}
        description="Workspace navigation"
        className="lg:hidden"
      >
        <SidebarContent pathname={pathname} variant="sheet" />
      </Drawer>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onOpenNav={() => setNavOpen(true)}
          onResetDemo={onResetDemo}
          resetting={resetting}
        />
        <main id="workspace-main" tabIndex={-1} className="min-w-0 flex-1 focus-visible:outline-none">
          <div className="mx-auto w-full max-w-[86rem] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

function SidebarContent({
  pathname,
  variant = 'rail',
}: {
  pathname: string;
  variant?: 'rail' | 'sheet';
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {variant === 'rail' ? (
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
          <Link
            href="/"
            className="rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          >
            <Wordmark />
          </Link>
        </div>
      ) : null}

      <nav aria-label="Workspace" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3">
        <p className="px-2.5 pb-2 pt-1 text-[0.625rem] font-semibold uppercase tracking-[0.09em] text-ink-subtle">
          The loop
        </p>
        <ul className="flex flex-col gap-0.5">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium',
                    'transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus',
                    active
                      ? 'bg-accent-soft text-accent-soft-ink'
                      : 'text-ink-muted hover:bg-surface-2 hover:text-ink'
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-accent transition-opacity duration-150',
                      active ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  <Icon
                    aria-hidden="true"
                    className={cn('size-4 shrink-0', active ? 'text-accent' : 'text-ink-subtle')}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Deliberately below the fold of the primary list, and quieter. */}
      <div className="shrink-0 border-t border-line p-3">
        <SettingsMenu />
        {SECONDARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'mt-0.5 flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[0.8125rem]',
                'transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus',
                active ? 'bg-surface-2 text-ink' : 'text-ink-subtle hover:bg-surface-2 hover:text-ink'
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <p className="px-2.5 pb-1 pt-3 text-[0.6875rem] leading-relaxed text-ink-subtle">
          Deterministic engine. No LLM in the decision path.
        </p>
      </div>
    </div>
  );
}

function SettingsMenu() {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const id = React.useId();

  React.useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[0.8125rem] text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus"
      >
        <Settings2 aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">Workspace &amp; settings</span>
      </button>

      {open ? (
        <div
          id={id}
          role="menu"
          aria-label="Workspace and settings"
          className="absolute bottom-full left-0 z-40 mb-1.5 w-64 animate-scale-in overflow-hidden rounded-lg border border-line bg-surface shadow-lg"
        >
          <ul className="p-1">
            {[
              { label: 'Bot & retrieval settings', icon: SlidersHorizontal },
              { label: 'Members & roles', icon: Settings2 },
            ].map((item) => (
              <li key={item.label}>
                <span
                  role="menuitem"
                  aria-disabled="true"
                  className="flex cursor-not-allowed items-center gap-2.5 rounded-md px-2.5 py-2 text-[0.8125rem] text-ink-subtle"
                >
                  <item.icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  <ProvenanceBadge
                    tier="planned"
                    size="sm"
                    iconOnly
                    tooltipSide="top"
                    className="ml-auto"
                  />
                </span>
              </li>
            ))}
            <li>
              <Link
                href="/capabilities"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[0.8125rem] text-ink transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus"
              >
                <Grid3x3 aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">Capability matrix</span>
              </Link>
            </li>
          </ul>
          <p className="border-t border-line bg-surface-2/60 px-3 py-2.5 text-xs leading-relaxed text-ink-subtle">
            Settings are designed but not built in the demo. The demo workspace has a single bot
            and a single fixed configuration.
          </p>
        </div>
      ) : null}
    </div>
  );
}
