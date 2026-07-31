'use client';

import * as React from 'react';
import { Eye } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';
import type { ApprovedCopy, ArticleTemplate, Patch } from '@/core/types';
import { composePreview, type PreviewSegment } from './model';

export interface LivePreviewProps {
  template: ArticleTemplate | null;
  copy: readonly ApprovedCopy[];
  patch: Patch;
  className?: string;
}

/**
 * WHAT THE BOT WOULD SAY — composed exactly the way the trusted renderer composes it.
 *
 * Reviewed copy is rendered plainly; an authorized value is tinted and carries its slot; an
 * unfilled slot is a VISIBLE placeholder rather than a silent omission, because a sentence
 * that reads fine with a missing fact is precisely the sentence nobody would check. Nothing
 * here is typed by anyone: the merchant supplies values, the template supplies the prose.
 */
export function LivePreview({ template, copy, patch, className }: LivePreviewProps) {
  const segments = React.useMemo(
    () => composePreview(template, copy, patch),
    [template, copy, patch]
  );
  const unfilled = segments.filter((s) => s.kind === 'unfilled').length;
  const runtime = segments.filter((s) => s.kind === 'product').length;

  if (!template) {
    return (
      <p className={cn('text-[0.8125rem] text-ink-subtle', className)}>
        The reviewed template this patch selected is not present in its base version, so there is
        nothing to compose. Nothing can be compiled from here either.
      </p>
    );
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {/* Neutral, not amber: the count is a description of the sentence below, not a
            verdict on the merchant. The placeholder inside the sentence still stands out,
            because a hole in prose the bot would say must be impossible to skim past. */}
        <Badge variant={unfilled === 0 ? 'ok' : 'neutral'} icon={<Eye />}>
          {unfilled === 0
            ? 'Every slot is filled'
            : `${unfilled} slot${unfilled === 1 ? '' : 's'} still unfilled`}
        </Badge>
        {runtime > 0 ? (
          <Badge variant="outline">{runtime} resolved at answer time</Badge>
        ) : null}
      </div>

      <p
        aria-live="polite"
        className="min-w-0 break-words rounded-lg border border-line bg-surface px-4 py-3.5 text-[0.9375rem] leading-relaxed text-ink"
      >
        {segments.map((segment) => (
          <Segment key={segment.id} segment={segment} />
        ))}
      </p>

      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.6875rem] text-ink-subtle">
        <Legend className="bg-surface-3" label="Reviewed copy — code-owned, never edited here" />
        <Legend
          className="bg-accent-soft text-accent-soft-ink"
          label="Your authorized value"
        />
        <Legend className="bg-warn-soft text-warn-ink" label="Not authorized yet" />
        <Legend className="bg-neutral-soft text-neutral-ink" label="Chosen at answer time" />
      </ul>
    </div>
  );
}

function Segment({ segment }: { segment: PreviewSegment }) {
  if (segment.kind === 'copy') {
    return <span className="rounded-sm bg-surface-3/60 px-0.5">{segment.text}</span>;
  }
  if (segment.kind === 'fact') {
    return (
      <span
        title={`slot ${String(segment.slot)} ← ${String(segment.key)} (${segment.provenance.kind})`}
        className="rounded-sm border border-accent-line bg-accent-soft px-1 font-medium text-accent-soft-ink"
      >
        {segment.text}
      </span>
    );
  }
  if (segment.kind === 'unfilled') {
    return (
      <span
        title={`slot ${String(segment.slot)} needs fact ${String(segment.key)}`}
        className="rounded-sm border border-dashed border-warn-line bg-warn-soft px-1 font-mono text-[0.8125rem] text-warn-ink"
      >
        {segment.text}
      </span>
    );
  }
  return (
    <span
      title={`slot ${String(segment.slot)} — product ${segment.field}`}
      className="rounded-sm border border-neutral-line bg-neutral-soft px-1 font-mono text-[0.8125rem] text-neutral-ink"
    >
      {segment.text}
    </span>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className={cn('inline-block size-3 rounded-sm border border-line', className)} />
      {label}
    </li>
  );
}
