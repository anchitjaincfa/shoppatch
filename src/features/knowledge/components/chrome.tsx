'use client';

/**
 * Small shared pieces for the Knowledge tabs.
 *
 * Kept together because they encode vocabulary rather than layout: a fact's lifecycle badge,
 * a provenance chip and the "expand this row" control all mean the same thing on every tab,
 * and a reference surface loses its authority the moment the same state is drawn two ways.
 */

import * as React from 'react';
import { ChevronRight, FileCheck2, Receipt, ShieldQuestion, UserCheck } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import type { Provenance } from '@/core/types';
import type { FactLifecycle } from '../lib/derive';
import { PROVENANCE_KIND_LABEL } from '../lib/format';

/** Monospaced identifier. Wraps rather than overflowing at 320px. */
export function Mono({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('break-all font-mono text-xs text-ink', className)}>{children}</span>
  );
}

export function Muted({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn('text-xs text-ink-subtle', className)}>{children}</span>;
}

const LIFECYCLE: Record<
  FactLifecycle,
  { label: string; variant: BadgeVariant; explanation: string }
> = {
  live: {
    label: 'Approved',
    variant: 'ok',
    explanation: 'Approved, effective now, and the revision the runtime resolves for this key.',
  },
  scheduled: {
    label: 'Scheduled',
    variant: 'accent',
    explanation: 'Approved, but its effective range has not opened yet.',
  },
  superseded: {
    label: 'Superseded',
    variant: 'neutral',
    explanation:
      'Replaced by a later revision. Kept because fact rows are insert-only — history is real, not reconstructed.',
  },
  expired: {
    label: 'Expired',
    variant: 'neutral',
    explanation: 'Approved, but its effective range has closed. Not resolvable.',
  },
  revoked: {
    label: 'Revoked',
    variant: 'danger',
    explanation:
      'Pulled by the live revocation overlay. Never resolvable, in any version, until a replacement is attested.',
  },
  draft: {
    label: 'Draft',
    variant: 'warn',
    explanation: 'Not approved. Never resolvable and never rendered to a shopper.',
  },
};

export const LIFECYCLE_ORDER: FactLifecycle[] = [
  'live',
  'superseded',
  'revoked',
  'expired',
  'scheduled',
  'draft',
];

export function lifecycleMeta(lifecycle: FactLifecycle) {
  return LIFECYCLE[lifecycle];
}

/**
 * Status is a word, not a colour. No tooltip: a table can carry fifty of these, and fifty
 * focusable tooltips is a worse keyboard experience than one legend under the table.
 */
export function LifecycleBadge({ lifecycle }: { lifecycle: FactLifecycle }) {
  const meta = LIFECYCLE[lifecycle];
  return (
    <Badge variant={meta.variant} dot>
      {meta.label}
    </Badge>
  );
}

/** The definition list that makes the badges above readable without hovering anything. */
export function LifecycleLegend({ used }: { used: readonly FactLifecycle[] }) {
  const shown = LIFECYCLE_ORDER.filter((l) => used.includes(l));
  if (shown.length === 0) return null;
  return (
    <dl className="flex flex-col gap-2">
      {shown.map((lifecycle) => (
        <div key={lifecycle} className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
          <dt className="shrink-0">
            <LifecycleBadge lifecycle={lifecycle} />
          </dt>
          <dd className="text-xs leading-relaxed text-ink-muted">
            {LIFECYCLE[lifecycle].explanation}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const PROVENANCE_ICON: Record<Provenance['kind'], React.ElementType> = {
  approved_document: FileCheck2,
  commerce_record: Receipt,
  merchant_attestation: UserCheck,
  unknown: ShieldQuestion,
};

export function ProvenanceChip({
  kind,
  className,
}: {
  kind: Provenance['kind'];
  className?: string;
}) {
  const Icon = PROVENANCE_ICON[kind];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-medium text-ink-muted',
        kind === 'unknown' && 'border-danger-line bg-danger-soft text-danger-ink',
        className
      )}
    >
      <Icon aria-hidden="true" className="size-3" />
      {PROVENANCE_KIND_LABEL[kind]}
    </span>
  );
}

/** The chevron button that opens an expandable table row. */
export function RowDisclosure({
  open,
  label,
  controls,
  onToggle,
}: {
  open: boolean;
  label: string;
  controls: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      className="inline-flex size-6 items-center justify-center rounded-md text-ink-subtle transition-colors hover:bg-surface-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ChevronRight
        aria-hidden="true"
        className={cn('size-4 transition-transform duration-150', open && 'rotate-90')}
      />
      <span className="sr-only">{label}</span>
    </button>
  );
}

/**
 * A stated design limitation. These are load-bearing on this surface — the trade-offs are
 * real, and hiding them would make the safety claims read as marketing.
 */
export function DesignNote({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border border-dashed border-line-strong bg-surface-2/50 px-4 py-3',
        className
      )}
    >
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
        {title}
      </p>
      <div className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-muted">{children}</div>
    </div>
  );
}

/** Consistent nested-detail container inside an expanded row. */
export function DetailPanel({
  title,
  children,
  className,
}: {
  title?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('rounded-lg border border-line bg-surface-2/60 p-3', className)}>
      {title ? (
        <p className="mb-2 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
          {title}
        </p>
      ) : null}
      {children}
    </div>
  );
}
