'use client';

import * as React from 'react';
import { CircleSlash, KeyRound, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { formatFactValue } from '@/core/runtime';
import type { DecisionFrame, FactResolution } from '@/core/types';
import { FACT_FAILURE_BLURB, FACT_FAILURE_LABEL } from '../lib/labels';
import { Mono, TraceEmpty, TraceGroup } from './primitives';

/**
 * The heart of the storyline.
 *
 * When the bot abstains on international shipping, THIS is the panel that shows why: an
 * article matched, it binds `shipping.international.regions`, and no approved fact carries
 * that key. Not a model that lacked confidence — a store that never authorized an answer.
 */
export function FactResolutions({ frame }: { frame: DecisionFrame }) {
  const resolutions = frame.retrieval.factResolutions;
  const failed = resolutions.filter((r) => r.failure !== null);

  return (
    <TraceGroup
      title="Fact resolutions"
      icon={<KeyRound />}
      hint="Each fact the selected article binds, and whether the pinned snapshot could authorize it."
      aside={
        resolutions.length > 0 ? (
          <Badge variant={failed.length > 0 ? 'danger' : 'ok'} dot>
            {failed.length > 0
              ? `${failed.length} of ${resolutions.length} unresolvable`
              : `${resolutions.length} resolved`}
          </Badge>
        ) : null
      }
    >
      {resolutions.length === 0 ? (
        <TraceEmpty>
          This turn did not require any fact — no article was selected, so no binding had to be
          satisfied.
        </TraceEmpty>
      ) : (
        <ul className="flex flex-col gap-2">
          {resolutions.map((r) => (
            <ResolutionRow key={`${String(r.slot)}:${String(r.key)}`} resolution={r} />
          ))}
        </ul>
      )}
    </TraceGroup>
  );
}

function ResolutionRow({ resolution }: { resolution: FactResolution }) {
  const ok = resolution.failure === null && resolution.resolved !== null;
  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg border px-3 py-2.5',
        ok ? 'border-line bg-surface' : 'border-danger-line bg-danger-soft'
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span aria-hidden="true" className={ok ? 'text-ok' : 'text-danger'}>
          {ok ? <ShieldCheck className="size-4" /> : <CircleSlash className="size-4" />}
        </span>
        <Mono className={cn(!ok && 'border-danger-line bg-surface text-danger-ink')}>
          {String(resolution.key)}
        </Mono>
        <span className="text-[0.6875rem] text-ink-subtle">
          slot <Mono>{String(resolution.slot)}</Mono>
        </span>
        <span className="ml-auto shrink-0">
          {ok ? (
            <Badge variant="ok">Resolved</Badge>
          ) : (
            <Badge variant="danger">{FACT_FAILURE_LABEL[resolution.failure!]}</Badge>
          )}
        </span>
      </div>

      {resolution.resolved ? (
        <div className="flex min-w-0 flex-col gap-1 pl-6">
          <p className="text-[0.8125rem] text-ink">
            {formatFactValue(resolution.resolved.value)}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-ink-subtle">
            <Mono>{String(resolution.resolved.factId)}</Mono>
            <span className="tabular">rev {resolution.resolved.revision}</span>
            <Mono title={String(resolution.resolved.valueHash)}>
              {String(resolution.resolved.valueHash).slice(0, 12)}…
            </Mono>
            <span>provenance: {resolution.resolved.provenance.kind}</span>
          </p>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1 pl-6">
          <p className="text-xs leading-relaxed text-danger-ink">
            {FACT_FAILURE_BLURB[resolution.failure ?? 'missing']}
          </p>
          <p className="text-[0.6875rem] text-ink-subtle">
            Raw failure code <Mono>{String(resolution.failure)}</Mono>. Until a merchant
            authorizes this key, every article that binds it stays unrenderable — which is the
            behaviour, not a bug in it.
          </p>
        </div>
      )}
    </li>
  );
}
