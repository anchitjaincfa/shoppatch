import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type AlertTone = 'info' | 'ok' | 'warn' | 'danger' | 'neutral';

const TONES: Record<AlertTone, { box: string; icon: string; Icon: React.ElementType }> = {
  info: { box: 'border-accent-line bg-accent-soft', icon: 'text-accent', Icon: Info },
  ok: { box: 'border-ok-line bg-ok-soft', icon: 'text-ok', Icon: CheckCircle2 },
  warn: { box: 'border-warn-line bg-warn-soft', icon: 'text-warn', Icon: AlertTriangle },
  danger: { box: 'border-danger-line bg-danger-soft', icon: 'text-danger', Icon: ShieldAlert },
  neutral: { box: 'border-line bg-surface-2', icon: 'text-ink-subtle', Icon: Info },
};

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: AlertTone;
  title?: React.ReactNode;
  icon?: React.ReactNode;
  /** Renders a dismiss control; you own the visibility state. */
  onDismiss?: () => void;
  action?: React.ReactNode;
}

/**
 * Callout / inline alert. The tone colour is always accompanied by an icon and
 * a written title, so meaning never rests on hue alone.
 */
export const Alert = React.forwardRef<HTMLDivElement, AlertProps>(function Alert(
  { className, tone = 'info', title, icon, onDismiss, action, children, ...props },
  ref
) {
  const t = TONES[tone];
  const Icon = t.Icon;
  return (
    <div
      ref={ref}
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-lg border px-4 py-3', t.box, className)}
      {...props}
    >
      <span aria-hidden="true" className={cn('mt-px shrink-0 [&>svg]:size-[1.05rem]', t.icon)}>
        {icon ?? <Icon />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title ? <p className="text-sm font-semibold text-ink">{title}</p> : null}
        {children ? (
          <div className="text-sm leading-relaxed text-ink-muted [&_a]:underline [&_a]:underline-offset-2">
            {children}
          </div>
        ) : null}
        {action ? <div className="mt-1.5 flex flex-wrap gap-2">{action}</div> : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-mr-1 -mt-1 shrink-0 self-start rounded-md p-1 text-ink-subtle transition-colors hover:bg-surface/60 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
});

export { Alert as Callout };
