'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';

type TabsVariant = 'underline' | 'pill';

interface TabsCtx {
  value: string;
  setValue: (v: string) => void;
  baseId: string;
  variant: TabsVariant;
  register: (v: string, el: HTMLButtonElement | null) => void;
  order: React.RefObject<string[]>;
  refs: React.RefObject<Map<string, HTMLButtonElement>>;
}

const Ctx = React.createContext<TabsCtx | null>(null);

/**
 * The next tab in `dir` that can actually be entered, wrapping once. Disabled
 * tabs are skipped rather than landed on: `.focus()` does nothing on a disabled
 * button, so stopping there would move the selection while leaving focus behind
 * — the arrow key would appear to have activated a tab you cannot use.
 * Returns undefined when nothing else is reachable.
 */
function reachable(
  list: readonly string[],
  from: number,
  dir: 1 | -1,
  isEnabled: (v: string) => boolean
): string | undefined {
  const n = list.length;
  for (let step = 1; step <= n; step += 1) {
    const candidate = list[(((from + dir * step) % n) + n) % n];
    if (candidate !== undefined && isEnabled(candidate)) return candidate;
  }
  return undefined;
}

function useTabs(component: string): TabsCtx {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error(`<${component}> must be rendered inside <Tabs>`);
  return ctx;
}

export interface TabsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /** Uncontrolled initial tab. */
  defaultValue?: string;
  /** Controlled tab value. */
  value?: string;
  onValueChange?: (value: string) => void;
  variant?: TabsVariant;
}

export function Tabs({
  defaultValue = '',
  value: controlled,
  onValueChange,
  variant = 'underline',
  className,
  children,
  ...props
}: TabsProps) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue);
  const baseId = React.useId();
  const order = React.useRef<string[]>([]);
  const refs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const value = controlled ?? uncontrolled;

  const setValue = React.useCallback(
    (v: string) => {
      if (controlled === undefined) setUncontrolled(v);
      onValueChange?.(v);
    },
    [controlled, onValueChange]
  );

  const register = React.useCallback((v: string, el: HTMLButtonElement | null) => {
    if (el) {
      refs.current.set(v, el);
      if (!order.current.includes(v)) order.current.push(v);
    } else {
      refs.current.delete(v);
      order.current = order.current.filter((x) => x !== v);
    }
  }, []);

  const ctx = React.useMemo<TabsCtx>(
    () => ({ value, setValue, baseId, variant, register, order, refs }),
    [value, setValue, baseId, variant, register]
  );

  return (
    <Ctx.Provider value={ctx}>
      <div className={cn('flex flex-col', className)} {...props}>
        {children}
      </div>
    </Ctx.Provider>
  );
}

export interface TabsListProps extends React.HTMLAttributes<HTMLDivElement> {
  'aria-label'?: string;
}

export function TabsList({ className, children, ...props }: TabsListProps) {
  const { variant } = useTabs('TabsList');
  return (
    <div
      role="tablist"
      className={cn(
        'scrollbar-thin flex min-w-0 items-center overflow-x-auto',
        variant === 'underline'
          ? 'gap-1 border-b border-line'
          : 'gap-1 rounded-lg border border-line bg-surface-2 p-1',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  count?: number;
  icon?: React.ReactNode;
}

export const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
  function TabsTrigger({ className, value, count, icon, children, disabled, ...props }, ref) {
    const { value: active, setValue, baseId, variant, register, order, refs } = useTabs('TabsTrigger');
    const selected = active === value;

    const setRefs = React.useCallback(
      (node: HTMLButtonElement | null) => {
        register(value, node);
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [ref, register, value]
    );

    function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
      const list = order.current;
      const i = list.indexOf(value);
      if (i < 0) return;
      const enabled = (v: string) => refs.current.get(v)?.disabled === false;

      let next: string | undefined;
      if (e.key === 'ArrowRight') next = reachable(list, i, 1, enabled);
      else if (e.key === 'ArrowLeft') next = reachable(list, i, -1, enabled);
      else if (e.key === 'Home') next = reachable(list, -1, 1, enabled);
      else if (e.key === 'End') next = reachable(list, list.length, -1, enabled);
      else return;

      // These four keys belong to the tablist even when there is nowhere to go.
      e.preventDefault();
      if (!next || next === value || !enabled(next)) return;
      setValue(next);
      refs.current.get(next)?.focus();
    }

    return (
      <button
        ref={setRefs}
        type="button"
        role="tab"
        id={`${baseId}-tab-${value}`}
        aria-selected={selected}
        aria-controls={`${baseId}-panel-${value}`}
        tabIndex={selected ? 0 : -1}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setValue(value);
        }}
        onKeyDown={onKeyDown}
        className={cn(
          'inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-medium transition-colors duration-150',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          'disabled:pointer-events-none disabled:opacity-50',
          variant === 'underline'
            ? cn(
                '-mb-px border-b-2 px-3 py-2.5',
                selected
                  ? 'border-accent text-ink'
                  : 'border-transparent text-ink-muted hover:border-line-strong hover:text-ink'
              )
            : cn(
                'rounded-md px-3 py-1.5',
                selected
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:bg-surface-3 hover:text-ink'
              ),
          className
        )}
        {...props}
      >
        {icon ? (
          <span aria-hidden="true" className="shrink-0 [&>svg]:size-4">
            {icon}
          </span>
        ) : null}
        {children}
        {typeof count === 'number' ? (
          <span
            className={cn(
              'tabular rounded-full px-1.5 py-px text-[0.6875rem] font-semibold',
              selected ? 'bg-accent-soft text-accent-soft-ink' : 'bg-surface-3 text-ink-muted'
            )}
          >
            {count}
          </span>
        ) : null}
      </button>
    );
  }
);

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
  /** Keep the panel mounted when inactive (preserves scroll / form state). */
  keepMounted?: boolean;
}

export function TabsContent({
  className,
  value,
  keepMounted,
  children,
  ...props
}: TabsContentProps) {
  const { value: active, baseId } = useTabs('TabsContent');
  const selected = active === value;
  if (!selected && !keepMounted) return null;

  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      tabIndex={0}
      hidden={!selected}
      className={cn('pt-4 focus-visible:outline-none', selected && 'animate-fade-in', className)}
      {...props}
    >
      {children}
    </div>
  );
}
