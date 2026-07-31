'use client';

import * as React from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface CodeBlockProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  code: string;
  /** Shown in the header strip — a filename, a hash, a record ref. */
  label?: React.ReactNode;
  language?: string;
  showLineNumbers?: boolean;
  copyable?: boolean;
  /** Caps height and scrolls; omit to render the whole block. */
  maxHeightClassName?: string;
  wrap?: boolean;
}

export const CodeBlock = React.forwardRef<HTMLDivElement, CodeBlockProps>(function CodeBlock(
  {
    className,
    code,
    label,
    language,
    showLineNumbers,
    copyable = true,
    maxHeightClassName = 'max-h-80',
    wrap,
    ...props
  },
  ref
) {
  const [copied, setCopied] = React.useState(false);
  const lines = React.useMemo(() => code.replace(/\n$/, '').split('\n'), [code]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable — the text is selectable anyway */
    }
  }

  return (
    <div
      ref={ref}
      className={cn('overflow-hidden rounded-lg border border-line bg-surface-2', className)}
      {...props}
    >
      {label || copyable ? (
        <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-1.5">
          <span className="truncate font-mono text-[0.6875rem] text-ink-subtle">{label}</span>
          {language ? (
            <span className="shrink-0 rounded border border-line px-1.5 py-px text-[0.625rem] uppercase tracking-wide text-ink-subtle">
              {language}
            </span>
          ) : null}
          {copyable ? (
            <button
              type="button"
              onClick={copy}
              className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[0.6875rem] font-medium text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {copied ? (
                <Check aria-hidden="true" className="size-3 text-ok" />
              ) : (
                <Copy aria-hidden="true" className="size-3" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className={cn('scrollbar-thin overflow-auto', maxHeightClassName)}>
        <pre
          className={cn(
            'min-w-full px-3 py-2.5 font-mono text-xs leading-[1.65] text-ink',
            wrap && 'whitespace-pre-wrap break-words'
          )}
        >
          <code>
            {showLineNumbers
              ? lines.map((line, i) => (
                  <span key={i} className="table-row">
                    <span className="table-cell select-none pr-3 text-right text-ink-subtle tabular">
                      {i + 1}
                    </span>
                    <span className="table-cell">{line || ' '}</span>
                  </span>
                ))
              : code}
          </code>
        </pre>
      </div>
    </div>
  );
});
