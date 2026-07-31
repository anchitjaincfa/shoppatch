import * as React from 'react';
import { cn } from '@/lib/cn';
import { Card } from '@/components/ui/Card';
import { ProvenanceBadge, type ProvenanceTier } from './ProvenanceBadge';

export interface SectionCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Right-hand slot in the header: filters, links, small buttons. */
  actions?: React.ReactNode;
  provenance?: ProvenanceTier;
  provenanceDetail?: React.ReactNode;
  icon?: React.ReactNode;
  footer?: React.ReactNode;
  /** Remove body padding when the child manages its own edges (tables, diffs). */
  flush?: boolean;
  headingLevel?: 'h2' | 'h3';
}

/** The default section container in the workspace: header, body, optional footer. */
export const SectionCard = React.forwardRef<HTMLDivElement, SectionCardProps>(function SectionCard(
  {
    className,
    title,
    description,
    actions,
    provenance,
    provenanceDetail,
    icon,
    footer,
    flush,
    headingLevel: Heading = 'h2',
    children,
    ...props
  },
  ref
) {
  return (
    <Card ref={ref} className={cn('overflow-hidden', className)} {...props}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-line px-5 py-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            {icon ? (
              <span aria-hidden="true" className="shrink-0 text-ink-subtle [&>svg]:size-4">
                {icon}
              </span>
            ) : null}
            <Heading className="truncate text-sm font-semibold tracking-tight text-ink">
              {title}
            </Heading>
            {provenance ? (
              <ProvenanceBadge tier={provenance} detail={provenanceDetail} size="sm" />
            ) : null}
          </div>
          {description ? (
            <p className="text-[0.8125rem] leading-relaxed text-ink-muted">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>

      <div className={cn(flush ? '' : 'px-5 py-4')}>{children}</div>

      {footer ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/50 px-5 py-3 text-xs text-ink-muted">
          {footer}
        </div>
      ) : null}
    </Card>
  );
});
