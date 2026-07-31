'use client';

import * as React from 'react';
import { BookMarked, Package, ShieldCheck, TextQuote } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import type { DecisionFrame, RenderedSegment } from '@/core/types';
import type { ManifestLens } from '../lib/manifest';
import { SEGMENT_BLURB, SEGMENT_LABEL, type SegmentKind } from '../lib/labels';
import { Mono, TraceEmpty, TraceGroup } from './primitives';

/**
 * ★ The single most persuasive panel in the product.
 *
 * The reply is not shown as a string. It is shown as the concatenation of its segments, each
 * one attributed to the thing that authorized it: reviewed copy, an authorized fact (with
 * key and revision), or a pinned product field. Hover or focus a segment and its source row
 * lights up — and vice versa.
 *
 * There is no fourth colour, because there is no fourth kind of segment. Free-typed prose is
 * not a thing the execution model can produce, and this panel is where that stops being a
 * claim and becomes something you can check character by character.
 */

const KIND_STYLE: Record<SegmentKind, { chip: string; span: string; Icon: React.ElementType }> = {
  copy: {
    chip: 'border-neutral-line bg-neutral-soft text-neutral-ink',
    span: 'bg-neutral-soft/70 decoration-neutral-line',
    Icon: BookMarked,
  },
  fact: {
    chip: 'border-accent-line bg-accent-soft text-accent-soft-ink',
    span: 'bg-accent-soft decoration-accent',
    Icon: ShieldCheck,
  },
  product: {
    chip: 'border-ok-line bg-ok-soft text-ok-ink',
    span: 'bg-ok-soft decoration-ok',
    Icon: Package,
  },
};

function kindOf(segment: RenderedSegment): SegmentKind {
  return segment.source.kind;
}

export function SegmentProvenance({
  frame,
  lens,
}: {
  frame: DecisionFrame;
  lens: ManifestLens;
}) {
  const [active, setActive] = React.useState<string | null>(null);
  const baseId = React.useId();
  const segments = frame.segments;

  const counts = React.useMemo(() => {
    const c: Record<SegmentKind, number> = { copy: 0, fact: 0, product: 0 };
    for (const s of segments) c[kindOf(s)] += 1;
    return c;
  }, [segments]);

  // The renderer defines renderedText as exactly this join; we recompute it so the claim is
  // verified on screen rather than trusted.
  const joined = segments.map((s) => s.text).join('');
  const intact = joined === frame.renderedText;

  if (segments.length === 0) {
    return (
      <TraceGroup
        title="Segment provenance"
        icon={<TextQuote />}
        hint="Every character of the reply, attributed to the thing that authorized it."
      >
        <TraceEmpty>This turn rendered no shopper-visible text.</TraceEmpty>
      </TraceGroup>
    );
  }

  return (
    <TraceGroup
      title="Segment provenance"
      icon={<TextQuote />}
      hint={
        <>
          {segments.length} segment{segments.length === 1 ? '' : 's'}, {counts.copy} from approved
          copy, {counts.fact} from authorized facts, {counts.product} from pinned product fields.
          Nothing was free-typed — there is no code path that could have.
        </>
      }
      aside={
        <Badge variant={intact ? 'ok' : 'danger'} dot>
          {intact ? 'concatenation intact' : 'concatenation broken'}
        </Badge>
      }
    >
      <div className="flex flex-col gap-4">
        {/* ── the reply, attributed ─────────────────────────────────────── */}
        <div className="rounded-lg border border-line bg-surface-2 px-3.5 py-3">
          <p className="text-sm leading-[2.1] text-ink">
            {segments.map((segment, i) => {
              const kind = kindOf(segment);
              const style = KIND_STYLE[kind];
              const isActive = active === String(segment.id);
              return (
                <button
                  key={String(segment.id)}
                  type="button"
                  aria-describedby={`${baseId}-src-${i}`}
                  aria-pressed={isActive}
                  onMouseEnter={() => setActive(String(segment.id))}
                  onMouseLeave={() => setActive((a) => (a === String(segment.id) ? null : a))}
                  onFocus={() => setActive(String(segment.id))}
                  onBlur={() => setActive((a) => (a === String(segment.id) ? null : a))}
                  onClick={() => setActive((a) => (a === String(segment.id) ? null : String(segment.id)))}
                  className={cn(
                    'cursor-help rounded-[3px] px-px text-left underline decoration-2 underline-offset-[3px] transition-shadow duration-100',
                    'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
                    style.span,
                    isActive && 'shadow-[0_0_0_2px_var(--focus)]'
                  )}
                >
                  {segment.text}
                  <sup className="ml-0.5 select-none font-mono text-[0.5625rem] font-semibold text-ink-subtle">
                    {i + 1}
                  </sup>
                </button>
              );
            })}
          </p>
        </div>

        {/* ── legend ────────────────────────────────────────────────────── */}
        <div className="flex flex-wrap gap-2">
          {(['copy', 'fact', 'product'] as SegmentKind[]).map((kind) => {
            const { chip, Icon } = KIND_STYLE[kind];
            return (
              <span
                key={kind}
                title={SEGMENT_BLURB[kind]}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium',
                  chip
                )}
              >
                <Icon aria-hidden="true" className="size-3" />
                {SEGMENT_LABEL[kind]}
                <span className="tabular opacity-70">{counts[kind]}</span>
              </span>
            );
          })}
        </div>

        {/* ── the sources ───────────────────────────────────────────────── */}
        <ol className="flex flex-col gap-1.5">
          {segments.map((segment, i) => {
            const kind = kindOf(segment);
            const { chip, Icon } = KIND_STYLE[kind];
            const isActive = active === String(segment.id);
            return (
              <li
                key={String(segment.id)}
                id={`${baseId}-src-${i}`}
                onMouseEnter={() => setActive(String(segment.id))}
                onMouseLeave={() => setActive((a) => (a === String(segment.id) ? null : a))}
                className={cn(
                  'flex min-w-0 items-start gap-2.5 rounded-lg border px-2.5 py-2 transition-colors duration-100',
                  isActive ? 'border-line-strong bg-surface-2' : 'border-transparent'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-px flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[0.625rem] font-semibold',
                    chip
                  )}
                >
                  {i + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Icon aria-hidden="true" className="size-3 shrink-0 text-ink-subtle" />
                    <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      {SEGMENT_LABEL[kind]}
                    </span>
                    <SourceDetail segment={segment} lens={lens} />
                  </span>
                  <span className="truncate text-xs text-ink-subtle">“{segment.text}”</span>
                </span>
              </li>
            );
          })}
        </ol>

        <p className="text-xs leading-relaxed text-ink-subtle">
          <span className="font-medium text-ink-muted">Invariant.</span>{' '}
          <span className="font-mono text-[0.6875rem]">
            renderedText === segments.map(s =&gt; s.text).join(&apos;&apos;)
          </span>{' '}
          — recomputed here from the segments above and{' '}
          {intact ? 'byte-identical to the stored reply.' : 'NOT matching the stored reply.'}
        </p>
      </div>
    </TraceGroup>
  );
}

function SourceDetail({ segment, lens }: { segment: RenderedSegment; lens: ManifestLens }) {
  const source = segment.source;
  if (source.kind === 'copy') {
    return (
      <>
        <Mono>{String(source.copyId)}</Mono>
        <span className="text-xs text-ink-subtle">code-owned, reviewed</span>
      </>
    );
  }
  if (source.kind === 'fact') {
    const c = source.citation;
    return (
      <>
        <Mono className="border-accent-line bg-accent-soft text-accent-soft-ink">
          {String(c.key)}
        </Mono>
        <span className="tabular text-xs text-ink-muted">rev {c.revision}</span>
        <Mono title={String(c.valueHash)}>{String(c.valueHash).slice(0, 10)}…</Mono>
      </>
    );
  }
  const product = lens.product(source.productId);
  return (
    <>
      <Mono className="border-ok-line bg-ok-soft text-ok-ink">{String(source.productId)}</Mono>
      <span className="text-xs text-ink-muted">
        .{source.field} · rev {source.revision}
      </span>
      {product ? <span className="truncate text-xs text-ink-subtle">{product.title}</span> : null}
    </>
  );
}
