'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastTone = 'info' | 'ok' | 'warn' | 'danger';

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** ms before auto-dismiss. Pass 0 to require an explicit dismiss. */
  duration?: number;
  action?: { label: string; onClick: () => void };
}

interface ToastRecord extends ToastOptions {
  id: string;
}

interface ToastApi {
  toast: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastCtx = React.createContext<ToastApi | null>(null);

/** Safe outside a provider — returns no-ops rather than throwing during SSR/tests. */
export function useToast(): ToastApi {
  const ctx = React.useContext(ToastCtx);
  return (
    ctx ?? {
      toast: () => '',
      dismiss: () => {},
      clear: () => {},
    }
  );
}

const TONES: Record<ToastTone, { icon: string; Icon: React.ElementType; rail: string }> = {
  info: { icon: 'text-accent', Icon: Info, rail: 'bg-accent' },
  ok: { icon: 'text-ok', Icon: CheckCircle2, rail: 'bg-ok' },
  warn: { icon: 'text-warn', Icon: AlertTriangle, rail: 'bg-warn' },
  danger: { icon: 'text-danger', Icon: ShieldAlert, rail: 'bg-danger' },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastRecord[]>([]);
  const timers = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = React.useCallback((id: string) => {
    const t = timers.current.get(id);
    if (t) {
      clearTimeout(t);
      timers.current.delete(id);
    }
    setItems((list) => list.filter((i) => i.id !== id));
  }, []);

  const toast = React.useCallback(
    (options: ToastOptions) => {
      const id = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      setItems((list) => [...list.slice(-3), { ...options, id }]);
      const duration = options.duration ?? 5200;
      if (duration > 0) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), duration)
        );
      }
      return id;
    },
    [dismiss]
  );

  const clear = React.useCallback(() => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current.clear();
    setItems([]);
  }, []);

  React.useEffect(() => {
    const map = timers.current;
    return () => map.forEach((t) => clearTimeout(t));
  }, []);

  const api = React.useMemo<ToastApi>(() => ({ toast, dismiss, clear }), [toast, dismiss, clear]);

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <ToastViewport items={items} onDismiss={dismiss} />
    </ToastCtx.Provider>
  );
}

function ToastViewport({
  items,
  onDismiss,
}: {
  items: ToastRecord[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-relevant="additions text"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:items-end"
    >
      {items.map((t) => {
        const tone = TONES[t.tone ?? 'info'];
        const Icon = tone.Icon;
        return (
          <div
            key={t.id}
            role={t.tone === 'danger' ? 'alert' : 'status'}
            className="pointer-events-auto relative flex w-full max-w-sm animate-slide-up items-start gap-3 overflow-hidden rounded-xl border border-line bg-surface p-3.5 pl-4 shadow-lg"
          >
            <span aria-hidden="true" className={cn('absolute left-0 top-0 h-full w-0.5', tone.rail)} />
            <Icon aria-hidden="true" className={cn('mt-px size-4 shrink-0', tone.icon)} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-sm font-semibold text-ink">{t.title}</p>
              {t.description ? (
                <p className="text-xs leading-relaxed text-ink-muted">{t.description}</p>
              ) : null}
              {t.action ? (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    onDismiss(t.id);
                  }}
                  className="mt-1.5 self-start rounded text-xs font-semibold text-accent underline underline-offset-2 hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {t.action.label}
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label={`Dismiss: ${t.title}`}
              className="-mr-1 -mt-1 shrink-0 rounded-md p-1 text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
