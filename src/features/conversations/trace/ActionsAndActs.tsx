'use client';

import * as React from 'react';
import { CornerDownRight, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { actsForAction } from '@/core/runtime';
import type { Act, DecisionFrame, PerformedAction } from '@/core/types';
import type { ManifestLens } from '../lib/manifest';
import { ACT_LABEL, REASON_LABEL } from '../lib/labels';
import { Mono, TraceEmpty, TraceGroup } from './primitives';

/**
 * Actions on the left, acts on the right, with the derivation drawn between them.
 *
 * `Act` is display vocabulary. If the runtime could assign it directly, every capability
 * claim in this UI would be an assertion about itself. Instead each act is computed from an
 * action that carries the evidence constituting it — `cited_source` specifically requires a
 * non-empty citation list — and this panel names which action produced which act so the
 * derivation is visible rather than promised.
 */
export function ActionsAndActs({ frame, lens }: { frame: DecisionFrame; lens: ManifestLens }) {
  const { actions, acts } = frame;

  const derivation = React.useMemo(() => {
    const map = new Map<Act, number[]>();
    actions.forEach((action, i) => {
      for (const act of actsForAction(action)) {
        const list = map.get(act);
        if (list) list.push(i);
        else map.set(act, [i]);
      }
    });
    return map;
  }, [actions]);

  return (
    <TraceGroup
      title="Actions → acts"
      icon={<Zap />}
      hint="Acts are derived from performed actions. Nothing on the right is asserted independently of something on the left."
    >
      {actions.length === 0 ? (
        <TraceEmpty>This turn performed no action.</TraceEmpty>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_auto_minmax(0,1fr)] lg:items-start">
          <ol className="flex min-w-0 flex-col gap-2">
            {actions.map((action, i) => (
              <li
                key={`${action.kind}-${i}`}
                className="flex min-w-0 gap-2.5 rounded-lg border border-line bg-surface px-3 py-2.5"
              >
                <span
                  aria-hidden="true"
                  className="mt-px flex size-5 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 font-mono text-[0.625rem] font-semibold text-ink-muted"
                >
                  A{i + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <Mono className="self-start border-accent-line bg-accent-soft text-accent-soft-ink">
                    {action.kind}
                  </Mono>
                  <ActionDetail action={action} lens={lens} />
                </span>
              </li>
            ))}
          </ol>

          <div
            aria-hidden="true"
            className="flex items-center justify-center pt-1 text-ink-subtle lg:h-full lg:items-start lg:pt-6"
          >
            <CornerDownRight className="size-4 rotate-90 lg:rotate-0" />
          </div>

          <ul className="flex min-w-0 flex-col gap-2">
            {acts.length === 0 ? (
              <li className="text-xs text-ink-subtle">no acts derived</li>
            ) : (
              acts.map((act) => (
                <li
                  key={act}
                  className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface-2 px-3 py-2"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge variant="ok">{ACT_LABEL[act]}</Badge>
                    <Mono>{act}</Mono>
                  </span>
                  <span className="text-[0.6875rem] text-ink-subtle">
                    derived from{' '}
                    {(derivation.get(act) ?? []).map((i) => `A${i + 1}`).join(', ') || '—'}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </TraceGroup>
  );
}

function ActionDetail({ action, lens }: { action: PerformedAction; lens: ManifestLens }) {
  switch (action.kind) {
    case 'policy_answer':
      return (
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-xs text-ink">{lens.articleTitle(action.articleId)}</span>
          <Citations citations={action.citations} />
        </span>
      );
    case 'objection_handled':
      return (
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-ink">objection “{action.label}”</span>
          <Citations citations={action.citations} />
        </span>
      );
    case 'recommendation':
      return (
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink">
          <span className="truncate">{lens.productTitle(action.productId)}</span>
          <span className="tabular text-ink-subtle">rev {action.productRevision}</span>
        </span>
      );
    case 'alternative':
      return (
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink">
          <span className="truncate">{lens.productTitle(action.productId)}</span>
          <span className="tabular text-ink-subtle">rev {action.productRevision}</span>
          <span className="tabular text-ink-subtle">
            stock {action.stockQtyAtDecision} at decision
          </span>
        </span>
      );
    case 'slot_question':
      return (
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          asked for <Mono>{String(action.slot)}</Mono> using <Mono>{String(action.copyId)}</Mono>
        </span>
      );
    case 'escalation':
      return (
        <span className="flex min-w-0 flex-col gap-0.5 text-xs">
          <span className="flex flex-wrap items-center gap-1.5 text-ink-muted">
            trigger <Mono>{action.triggerId}</Mono>
          </span>
          <span className="text-ink">{action.reason}</span>
        </span>
      );
    case 'abstention':
      return (
        <span className="flex min-w-0 flex-col gap-0.5 text-xs">
          <span className="text-ink">{REASON_LABEL[action.reason]}</span>
          <Mono className="self-start">{action.reason}</Mono>
        </span>
      );
  }
}

function Citations({
  citations,
}: {
  citations: readonly { key: string | { toString(): string }; revision: number }[];
}) {
  if (citations.length === 0) {
    return <span className="text-[0.6875rem] text-ink-subtle">no citations</span>;
  }
  return (
    <span className="flex flex-wrap items-center gap-1">
      {citations.map((c) => (
        <Mono key={`${String(c.key)}@${c.revision}`}>
          {String(c.key)}@{c.revision}
        </Mono>
      ))}
    </span>
  );
}
