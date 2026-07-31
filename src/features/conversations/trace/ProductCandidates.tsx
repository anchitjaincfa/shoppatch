'use client';

import * as React from 'react';
import { Package } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { BadgeVariant } from '@/components/ui/Badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/Table';
import type { DecisionFrame, ProductCandidate } from '@/core/types';
import type { ManifestLens } from '../lib/manifest';
import { fmtScore } from '../lib/labels';
import { Mono, Num, TraceEmpty, TraceGroup } from './primitives';

const ROLE_TONE: Record<ProductCandidate['role'], BadgeVariant> = {
  recommended: 'ok',
  alternative: 'accent',
  considered: 'outline',
};

/**
 * Product matching, including the ones it declined to offer and why.
 *
 * `stockQtyAtDecision` is recorded rather than read live: the honest question is not "is it in
 * stock now" but "what did the bot believe when it decided", which is the only number that
 * explains the reply a shopper actually received.
 */
export function ProductCandidates({
  frame,
  lens,
}: {
  frame: DecisionFrame;
  lens: ManifestLens;
}) {
  const candidates = frame.productCandidates;

  return (
    <TraceGroup
      title="Product candidates"
      icon={<Package />}
      hint="Every product considered, its stock at decision time, and the stated reason any of them were rejected."
    >
      {candidates.length === 0 ? (
        <TraceEmpty>No product matching ran on this turn.</TraceEmpty>
      ) : (
        <TableScroll className="max-h-[20rem]">
          <Table density="compact">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Product</TableHeaderCell>
                <TableHeaderCell numeric>Score</TableHeaderCell>
                <TableHeaderCell numeric>Stock @ decision</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Rejected because</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {candidates.map((c) => {
                const product = lens.product(c.productId);
                return (
                  <TableRow key={String(c.productId)}>
                    <TableCell>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-[0.8125rem] text-ink">
                          {product?.title ?? String(c.productId)}
                        </span>
                        <Mono className="self-start">
                          {product?.sku ?? String(c.productId)}
                        </Mono>
                      </span>
                    </TableCell>
                    <TableCell numeric nowrap>
                      <Num>{fmtScore(c.score)}</Num>
                    </TableCell>
                    <TableCell numeric nowrap>
                      <Num className={c.stockQtyAtDecision === 0 ? 'text-danger-ink' : undefined}>
                        {c.stockQtyAtDecision}
                      </Num>
                    </TableCell>
                    <TableCell nowrap>
                      <Badge variant={ROLE_TONE[c.role]}>{c.role}</Badge>
                    </TableCell>
                    <TableCell>
                      {c.rejectedBecause ? (
                        <span className="text-xs leading-relaxed text-danger-ink">
                          {c.rejectedBecause}
                        </span>
                      ) : (
                        <span className="text-xs text-ink-subtle">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableScroll>
      )}
    </TraceGroup>
  );
}
