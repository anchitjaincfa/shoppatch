import * as React from 'react';
import { cn } from '@/lib/cn';
import { ProvenanceBadge, type ProvenanceTier } from './ProvenanceBadge';

export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons, filters — right-aligned, wraps below the title on small screens. */
  actions?: React.ReactNode;
  /** Sits beside the title. Omit when the page mixes tiers per section. */
  provenance?: ProvenanceTier;
  provenanceDetail?: React.ReactNode;
  /** Breadcrumb or eyebrow text above the title. */
  eyebrow?: React.ReactNode;
  /** Chips, counts or tabs rendered under the description. */
  meta?: React.ReactNode;
}

export function PageHeader({
  className,
  title,
  description,
  actions,
  provenance,
  provenanceDetail,
  eyebrow,
  meta,
  ...props
}: PageHeaderProps) {
  return (
    <header className={cn('flex flex-col gap-4 pb-6', className)} {...props}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          {eyebrow ? (
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
              {eyebrow}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-[1.4rem]">
              {title}
            </h1>
            {provenance ? (
              <ProvenanceBadge tier={provenance} detail={provenanceDetail} tooltipSide="bottom" />
            ) : null}
          </div>
          {description ? (
            <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">{description}</p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
        ) : null}
      </div>
      {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
    </header>
  );
}
