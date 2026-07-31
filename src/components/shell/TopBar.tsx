'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronsUpDown,
  HardDrive,
  Menu,
  RotateCcw,
  Store,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Tooltip } from '@/components/ui/Tooltip';
import { ProvenanceBadge } from './ProvenanceBadge';
import { ThemeToggle } from './ThemeToggle';

export interface WorkspaceOption {
  id: string;
  name: string;
  detail: string;
}

export const DEFAULT_WORKSPACES: readonly WorkspaceOption[] = [
  { id: 'ws_northwind', name: 'Northwind Outfitters', detail: 'Built-in demo storefront' },
] as const;

export interface TopBarProps {
  /** Opens the mobile navigation sheet. Supplied by AppShell. */
  onOpenNav?: () => void;
  /** Wired by the demo-state owner; this component only asks. */
  onResetDemo?: () => void;
  resetting?: boolean;
  workspaces?: readonly WorkspaceOption[];
  activeWorkspaceId?: string;
  className?: string;
}

export function TopBar({
  onOpenNav,
  onResetDemo,
  resetting,
  workspaces = DEFAULT_WORKSPACES,
  activeWorkspaceId,
  className,
}: TopBarProps) {
  const active = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0]!;

  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-canvas/85 px-3 backdrop-blur-md sm:px-4',
        className
      )}
    >
      {onOpenNav ? (
        <button
          type="button"
          onClick={onOpenNav}
          aria-label="Open navigation"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface text-ink-muted shadow-xs transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:hidden"
        >
          <Menu aria-hidden="true" className="size-4" />
        </button>
      ) : null}

      <WorkspaceSwitcher workspaces={workspaces} active={active} />

      <div className="ml-auto flex min-w-0 items-center gap-2">
        <SandboxPill />
        <Tooltip content="Clears the local demo workspace and re-seeds the scenario dataset." side="bottom">
          <Button
            variant="secondary"
            size="sm"
            onClick={onResetDemo}
            loading={resetting}
            loadingLabel="Resetting the demo workspace"
            leadingIcon={<RotateCcw />}
          >
            <span className="hidden sm:inline">Reset demo</span>
            <span className="sr-only sm:hidden">Reset demo</span>
          </Button>
        </Tooltip>
        <ThemeToggle />
      </div>
    </header>
  );
}

function SandboxPill() {
  return (
    <Tooltip
      side="bottom"
      wide
      content={
        <span className="flex flex-col gap-1">
          <span className="font-semibold text-ink">Demo sandbox</span>
          <span className="text-ink-muted">
            Everything you do here is written to this browser only. No store is connected, no
            account is required, and nothing leaves the device.
          </span>
        </span>
      }
    >
      <span
        className="inline-flex max-w-full shrink items-center gap-1.5 rounded-full border border-accent-line bg-accent-soft px-2.5 py-1 text-[0.6875rem] font-semibold text-accent-soft-ink"
        tabIndex={0}
        role="note"
      >
        <HardDrive aria-hidden="true" className="size-3 shrink-0" />
        <span className="truncate">
          Demo sandbox
          <span aria-hidden="true" className="mx-1 hidden opacity-45 sm:inline">
            ·
          </span>
          <span className="hidden sm:inline">stored on this device</span>
          <span className="sr-only sm:hidden">stored on this device</span>
        </span>
      </span>
    </Tooltip>
  );
}

function WorkspaceSwitcher({
  workspaces,
  active,
}: {
  workspaces: readonly WorkspaceOption[];
  active: WorkspaceOption;
}) {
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
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-w-0 max-w-[8.5rem] items-center gap-2 rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-left shadow-xs transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:max-w-xs"
      >
        <span
          aria-hidden="true"
          className="flex size-5 shrink-0 items-center justify-center rounded bg-accent text-accent-ink"
        >
          <Store className="size-3" />
        </span>
        <span className="truncate text-[0.8125rem] font-medium text-ink">{active.name}</span>
        <ChevronsUpDown aria-hidden="true" className="ml-auto size-3.5 shrink-0 text-ink-subtle" />
      </button>

      {open ? (
        <div
          id={id}
          role="menu"
          aria-label="Workspaces"
          className="absolute left-0 top-full z-40 mt-1.5 w-72 animate-scale-in overflow-hidden rounded-lg border border-line bg-surface shadow-lg"
        >
          <ul className="p-1">
            {workspaces.map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={w.id === active.id}
                  onClick={() => setOpen(false)}
                  className="flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus"
                >
                  <Check
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 size-3.5 shrink-0 text-ok',
                      w.id === active.id ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[0.8125rem] font-medium text-ink">{w.name}</span>
                    <span className="truncate text-xs text-ink-subtle">{w.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-start gap-2 border-t border-line bg-surface-2/60 px-3 py-2.5">
            <ProvenanceBadge tier="planned" size="sm" tooltipSide="bottom" />
            <p className="text-xs leading-relaxed text-ink-subtle">
              Multi-workspace switching and per-client isolation are designed but not built in
              this demo.{' '}
              <Link
                href="/capabilities"
                className="font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
              >
                See the capability matrix
              </Link>
              .
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
