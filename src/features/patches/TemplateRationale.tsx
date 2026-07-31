'use client';

import * as React from 'react';
import { FileText, ListOrdered } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { TEMPLATE_MATCH_WEIGHTS, scoreTemplates } from '@/core/patches/draft';
import type { ArticleTemplate, GapCluster, Patch } from '@/core/types';

export interface TemplateRationaleProps {
  patch: Patch;
  cluster: GapCluster | null;
  templates: readonly ArticleTemplate[];
  template: ArticleTemplate | null;
}

/**
 * WHY THIS TEMPLATE. The selection is arithmetic, not judgement, so it is shown as
 * arithmetic: the matched cluster terms, the matched fact keys, the slot coverage and the
 * named weight behind each contribution. Every rival template and its score is one click
 * away, so "it picked this one" is inspectable rather than asserted.
 */
export function TemplateRationale({
  patch,
  cluster,
  templates,
  template,
}: TemplateRationaleProps) {
  const ranked = React.useMemo(
    () => (cluster ? scoreTemplates(cluster, templates) : []),
    [cluster, templates]
  );
  const chosen = ranked.find((r) => r.templateId === patch.proposedArticle.templateId) ?? null;
  const bindings = patch.proposedArticle.factBindings;
  const slots = Object.keys(bindings).sort();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex min-w-0 items-center gap-2 text-[0.8125rem] font-medium text-ink">
            <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-subtle" />
            <span className="truncate">{template?.name ?? 'Template not found in base version'}</span>
          </p>
          <p className="font-mono text-[0.6875rem] text-ink-subtle">
            {String(patch.proposedArticle.templateId)} · topic {patch.proposedArticle.topic}
          </p>
        </div>
        {chosen ? (
          <Badge variant="accent">
            score {chosen.score} · rank {ranked.findIndex((r) => r.templateId === chosen.templateId) + 1} of {ranked.length}
          </Badge>
        ) : null}
      </div>

      <p className="text-xs leading-relaxed text-ink-muted">
        You are choosing a <strong className="font-medium text-ink">reviewed</strong> template,
        not writing one. Its sentence is already approved; the slots below are the only places
        your values appear.
      </p>

      {chosen ? (
        <ul className="flex flex-col gap-1">
          {chosen.reasons.map((r, i) => (
            <li
              key={i}
              className="flex gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink-muted"
            >
              <span aria-hidden="true" className="text-ink-subtle">
                ·
              </span>
              <span className="min-w-0 break-words">{r}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {chosen && (chosen.matchedTopicTerms.length > 0 || chosen.matchedNameTerms.length > 0) ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            matched terms
          </span>
          {[...chosen.matchedTopicTerms, ...chosen.matchedNameTerms].map((t) => (
            <span
              key={t}
              className="rounded border border-accent-line bg-accent-soft px-1.5 py-0.5 font-mono text-[0.6875rem] text-accent-soft-ink"
            >
              {t}
            </span>
          ))}
        </div>
      ) : null}

      {chosen && chosen.matchedFactKeys.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
            matched fact keys
          </span>
          {chosen.matchedFactKeys.map((k) => (
            <span
              key={String(k)}
              className="rounded border border-accent-line bg-accent-soft px-1.5 py-0.5 font-mono text-[0.6875rem] text-accent-soft-ink"
            >
              {String(k)}
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
          slot bindings — the required fact keys
        </p>
        <ul className="flex flex-col gap-1">
          {slots.map((slot) => (
            <li
              key={slot}
              className="flex flex-wrap items-baseline gap-x-2 rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-[0.6875rem]"
            >
              <span className="text-ink-muted">{slot}</span>
              <span aria-hidden="true" className="text-ink-subtle">
                →
              </span>
              <span className="min-w-0 break-all text-ink">
                {String(bindings[slot as keyof typeof bindings])}
              </span>
            </li>
          ))}
          {slots.length === 0 ? (
            <li className="text-xs text-ink-subtle">This template needs no facts.</li>
          ) : null}
        </ul>
      </div>

      {ranked.length > 1 ? (
        <details className="rounded-lg border border-line bg-surface-2">
          <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium text-ink-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
            <ListOrdered aria-hidden="true" className="size-3.5" />
            All {ranked.length} reviewed templates, scored
          </summary>
          <div className="scrollbar-thin max-h-64 overflow-y-auto border-t border-line">
            <ul className="divide-y divide-line">
              {ranked.map((r) => {
                const t = templates.find((x) => x.id === r.templateId);
                const isChosen = r.templateId === patch.proposedArticle.templateId;
                return (
                  <li
                    key={String(r.templateId)}
                    className={
                      'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-1.5 ' +
                      (isChosen ? 'bg-accent-soft/50' : '')
                    }
                  >
                    <span className="min-w-0 truncate text-xs text-ink-muted">
                      {t?.name ?? String(r.templateId)}
                      {isChosen ? (
                        <span className="ml-1.5 text-[0.625rem] uppercase tracking-wide text-accent">
                          chosen
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 tabular font-mono text-[0.6875rem] text-ink-subtle">
                      {r.score}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="border-t border-line px-3 py-2 text-[0.6875rem] leading-relaxed text-ink-subtle">
            Weights: topic term +{TEMPLATE_MATCH_WEIGHTS.topicTerm}, name term +
            {TEMPLATE_MATCH_WEIGHTS.nameTerm}, fact key naming the topic +
            {TEMPLATE_MATCH_WEIGHTS.factKeyTopic}, fact key naming a slot +
            {TEMPLATE_MATCH_WEIGHTS.factKeySlot}, slot coverage × {TEMPLATE_MATCH_WEIGHTS.slotCoverage}.
            Ties break on template id, so the ranking is total and reproducible.
          </p>
        </details>
      ) : null}
    </div>
  );
}
