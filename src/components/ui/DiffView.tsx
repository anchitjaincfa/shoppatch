'use client';

import * as React from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useMediaQuery } from './use-media-query';

export type DiffOp = 'same' | 'add' | 'del';

export interface DiffLine {
  op: DiffOp;
  /** 1-based line number in the "before" document, if present there. */
  beforeNo: number | null;
  /** 1-based line number in the "after" document, if present there. */
  afterNo: number | null;
  text: string;
}

/** Line-level LCS diff. Deterministic, dependency-free, adequate for KB articles. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\n$/, '').split('\n');
  const b = after.replace(/\n$/, '').split('\n');
  const n = a.length;
  const m = b.length;

  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ op: 'same', beforeNo: i + 1, afterNo: j + 1, text: a[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ op: 'del', beforeNo: i + 1, afterNo: null, text: a[i]! });
      i++;
    } else {
      out.push({ op: 'add', beforeNo: null, afterNo: j + 1, text: b[j]! });
      j++;
    }
  }
  while (i < n) {
    out.push({ op: 'del', beforeNo: i + 1, afterNo: null, text: a[i]! });
    i++;
  }
  while (j < m) {
    out.push({ op: 'add', beforeNo: null, afterNo: j + 1, text: b[j]! });
    j++;
  }
  return out;
}

interface Pair {
  left: DiffLine | null;
  right: DiffLine | null;
}

function pair(lines: DiffLine[]): Pair[] {
  const rows: Pair[] = [];
  let k = 0;
  while (k < lines.length) {
    const line = lines[k]!;
    if (line.op === 'same') {
      rows.push({ left: line, right: line });
      k++;
      continue;
    }
    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (k < lines.length && lines[k]!.op === 'del') dels.push(lines[k++]!);
    while (k < lines.length && lines[k]!.op === 'add') adds.push(lines[k++]!);
    const span = Math.max(dels.length, adds.length);
    for (let x = 0; x < span; x++) {
      rows.push({ left: dels[x] ?? null, right: adds[x] ?? null });
    }
  }
  return rows;
}

const OP_STYLE: Record<DiffOp, string> = {
  same: 'bg-transparent',
  add: 'bg-diff-add-bg',
  del: 'bg-diff-del-bg',
};

const OP_MARK: Record<DiffOp, string> = { same: ' ', add: '+', del: '−' };

function LineNo({ value }: { value: number | null }) {
  return (
    <span
      aria-hidden="true"
      className="tabular w-9 shrink-0 select-none border-r border-line px-1.5 text-right text-[0.6875rem] leading-[1.7] text-ink-subtle"
    >
      {value ?? ''}
    </span>
  );
}

function Cell({ line, side }: { line: DiffLine | null; side: 'before' | 'after' }) {
  if (!line) {
    return <div className="flex min-h-[1.7em] bg-surface-2/60" aria-hidden="true" />;
  }
  return (
    <div className={cn('flex min-w-0', OP_STYLE[line.op])}>
      <LineNo value={side === 'before' ? line.beforeNo : line.afterNo} />
      <span
        aria-hidden="true"
        className={cn(
          'w-4 shrink-0 select-none text-center font-mono text-[0.6875rem] leading-[1.7]',
          line.op === 'add' && 'text-ok-ink',
          line.op === 'del' && 'text-danger-ink',
          line.op === 'same' && 'text-ink-subtle'
        )}
      >
        {OP_MARK[line.op]}
      </span>
      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words px-1.5 font-mono text-xs leading-[1.7] text-ink">
        {line.text || ' '}
      </span>
    </div>
  );
}

export interface DiffViewProps extends React.HTMLAttributes<HTMLDivElement> {
  before: string;
  after: string;
  beforeLabel?: string;
  afterLabel?: string;
  /** `auto` = side-by-side when there is room, unified when there isn't. */
  mode?: 'auto' | 'split' | 'unified';
  maxHeightClassName?: string;
  /** Hide the +/− legend when the surrounding context already explains it. */
  showLegend?: boolean;
}

/**
 * Side-by-side diff that degrades to a unified list on narrow screens. Added and
 * removed lines carry a +/− glyph and a written legend, so the green/red fill is
 * reinforcement rather than the signal itself.
 */
export const DiffView = React.forwardRef<HTMLDivElement, DiffViewProps>(function DiffView(
  {
    className,
    before,
    after,
    beforeLabel = 'Current',
    afterLabel = 'Proposed',
    mode = 'auto',
    maxHeightClassName = 'max-h-[28rem]',
    showLegend = true,
    ...props
  },
  ref
) {
  const wide = useMediaQuery('(min-width: 900px)');
  const lines = React.useMemo(() => diffLines(before, after), [before, after]);
  const rows = React.useMemo(() => pair(lines), [lines]);
  const split = mode === 'split' || (mode === 'auto' && wide);

  const added = lines.filter((l) => l.op === 'add').length;
  const removed = lines.filter((l) => l.op === 'del').length;

  return (
    <div
      ref={ref}
      className={cn('overflow-hidden rounded-lg border border-line bg-surface', className)}
      {...props}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-surface-2 px-3 py-2">
        <div className={cn('flex min-w-0 items-center gap-4', split ? 'flex-1' : '')}>
          <span className="truncate text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            {split ? beforeLabel : `${beforeLabel} → ${afterLabel}`}
          </span>
          {split ? (
            <span className="truncate text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              {afterLabel}
            </span>
          ) : null}
        </div>
        {showLegend ? (
          <div className="flex items-center gap-3 text-[0.6875rem] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <Plus aria-hidden="true" className="size-3 text-ok" />
              <span className="tabular">{added}</span> added
            </span>
            <span className="inline-flex items-center gap-1">
              <Minus aria-hidden="true" className="size-3 text-danger" />
              <span className="tabular">{removed}</span> removed
            </span>
          </div>
        ) : null}
      </div>

      <div className={cn('scrollbar-thin overflow-auto', maxHeightClassName)}>
        {split ? (
          <div className="grid min-w-0 grid-cols-2 divide-x divide-line">
            <div className="min-w-0">
              {rows.map((r, i) => (
                <Cell key={`l-${i}`} line={r.left} side="before" />
              ))}
            </div>
            <div className="min-w-0">
              {rows.map((r, i) => (
                <Cell key={`r-${i}`} line={r.right} side="after" />
              ))}
            </div>
          </div>
        ) : (
          <div className="min-w-0">
            {lines.map((l, i) => (
              <Cell key={`u-${i}`} line={l} side={l.op === 'del' ? 'before' : 'after'} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
