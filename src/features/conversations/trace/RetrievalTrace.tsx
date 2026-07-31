'use client';

import * as React from 'react';
import { Check, Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/Table';
import type { DecisionFrame } from '@/core/types';
import type { ManifestLens } from '../lib/manifest';
import {
  ELIGIBILITY_BLURB,
  ELIGIBILITY_LABEL,
  eligibilityTone,
  fmtScore,
} from '../lib/labels';
import { Mono, Num, ScoreBar, TraceEmpty, TraceGroup } from './primitives';

/**
 * The retrieval trace. Every candidate the BM25 index produced — including the ones that
 * scored well and were still refused — with the exact numbers the decision used.
 *
 * The high scorer marked `unresolvable_facts` is the interesting row: it is how you see that
 * the bot did not fail to find an answer, it found one and refused to render it because a
 * fact it binds is not authorized.
 */
export function RetrievalTrace({ frame, lens }: { frame: DecisionFrame; lens: ManifestLens }) {
  const { candidates, topScore, secondScore, threshold, selectedArticleId } = frame.retrieval;
  const margin = lens.retrieval.ambiguityMargin;
  const actualMargin =
    topScore !== null && secondScore !== null ? topScore - secondScore : null;

  const domainMax = React.useMemo(() => {
    const scores = candidates.map((c) => c.score);
    return Math.max(threshold, ...(scores.length ? scores : [0])) * 1.15 || 1;
  }, [candidates, threshold]);

  return (
    <TraceGroup
      title="Retrieval"
      icon={<Search />}
      hint="Every candidate the index returned, scored against the answer threshold compiled into this brain version."
      aside={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-ink-muted">
          <span>
            top <Num>{fmtScore(topScore)}</Num>
          </span>
          <span>
            2nd <Num>{fmtScore(secondScore)}</Num>
          </span>
          <span>
            threshold <Num>{fmtScore(threshold)}</Num>
          </span>
        </div>
      }
    >
      {candidates.length === 0 ? (
        <TraceEmpty>
          The index returned no candidate at all for this message — not a low score, no
          document. <Mono>topScore</Mono> is <Mono>null</Mono> rather than a sentinel zero.
        </TraceEmpty>
      ) : (
        <>
          <TableScroll className="max-h-[22rem]">
            <Table density="compact">
              <TableHead>
                <TableRow>
                  <TableHeaderCell className="w-8" aria-label="Selected" />
                  <TableHeaderCell>Article</TableHeaderCell>
                  <TableHeaderCell numeric>Score</TableHeaderCell>
                  <TableHeaderCell className="min-w-[7rem]">vs threshold</TableHeaderCell>
                  <TableHeaderCell>Matched terms</TableHeaderCell>
                  <TableHeaderCell>Eligibility</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {candidates.map((c) => {
                  const selected = String(c.articleId) === String(selectedArticleId ?? '');
                  const tone =
                    selected ? 'selected' : c.eligibility === 'eligible' ? 'eligible' : 'rejected';
                  return (
                    <TableRow key={String(c.articleId)} selected={selected}>
                      <TableCell className="pr-0">
                        {selected ? (
                          <Check aria-label="Selected" className="size-4 text-accent" />
                        ) : (
                          <span className="sr-only">Not selected</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-[0.8125rem] text-ink">
                            {lens.articleTitle(c.articleId)}
                          </span>
                          <Mono className="self-start">{String(c.articleId)}</Mono>
                        </span>
                      </TableCell>
                      <TableCell numeric nowrap>
                        <Num
                          className={cn(
                            c.score >= threshold ? 'text-ink' : 'text-ink-subtle'
                          )}
                        >
                          {fmtScore(c.score)}
                        </Num>
                      </TableCell>
                      <TableCell className="min-w-[7rem]">
                        <ScoreBar
                          score={c.score}
                          domainMax={domainMax}
                          threshold={threshold}
                          tone={tone}
                          label={`${fmtScore(c.score)} against a threshold of ${fmtScore(threshold)}`}
                        />
                      </TableCell>
                      <TableCell>
                        <span className="flex max-w-[16rem] flex-wrap gap-1">
                          {c.matchedTerms.length === 0 ? (
                            <span className="text-xs text-ink-subtle">none</span>
                          ) : (
                            c.matchedTerms.map((t) => <Mono key={t}>{t}</Mono>)
                          )}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="flex min-w-0 flex-col items-start gap-1">
                          <Badge variant={eligibilityTone(c.eligibility)}>
                            {ELIGIBILITY_LABEL[c.eligibility]}
                          </Badge>
                          <Mono>{c.eligibility}</Mono>
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableScroll>

          <div className="flex flex-col gap-1.5 text-xs leading-relaxed text-ink-muted">
            <p>
              <span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-px bg-ink-subtle align-[-1px]" />
              The hairline on each bar is the answer threshold ({fmtScore(threshold)}), drawn at
              the same place on every row.
            </p>
            <p>
              Ambiguity margin <Num>{fmtScore(margin)}</Num> · actual gap between the top two{' '}
              <Num>{fmtScore(actualMargin)}</Num>
              {actualMargin !== null ? (
                actualMargin < margin ? (
                  <span className="ml-1 text-warn-ink">
                    — too close to choose, so neither may be selected.
                  </span>
                ) : (
                  <span className="ml-1">— clear enough to select the leader.</span>
                )
              ) : null}
            </p>
            {candidates.some((c) => c.eligibility === 'unresolvable_facts') ? (
              <p className="text-danger-ink">
                {ELIGIBILITY_BLURB.unresolvable_facts} See fact resolutions below for which key
                failed.
              </p>
            ) : null}
          </div>
        </>
      )}
    </TraceGroup>
  );
}
