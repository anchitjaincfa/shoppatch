'use client';

/**
 * What actually changed between two immutable versions.
 *
 * The diff is computed by `core/patches/diff.ts`, not here — this file arranges the result.
 * Note what a manifest diff is allowed to show: BINDINGS and FACT VALUES. It never shows "the
 * new answer text", because no such string exists. Shopper-visible prose is assembled at
 * render time from code-owned copy blocks plus the fact snapshots listed below, so the fact
 * table *is* the behaviour change.
 */

import * as React from 'react';
import { ArrowRight, GitCompareArrows } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/Table';
import { SectionCard } from '@/components/shell/SectionCard';
import type { BrainVersion, VersionId } from '@/core/types';
import { diffManifests, type ChangeKind } from '@/core/patches/diff';
import { formatDate } from '@/lib/workspace/format';
import { HashChip, WrappingTitle } from './atoms';
import { versionById, versionLabel } from './lib/model';

export interface ManifestDiffPanelProps {
  versions: readonly BrainVersion[];
  baseId: VersionId | null;
  targetId: VersionId | null;
  onBaseChange(id: string): void;
  onTargetChange(id: string): void;
}

const CHANGE_VARIANT: Record<ChangeKind, BadgeVariant> = {
  added: 'ok',
  changed: 'warn',
  removed: 'danger',
};

function ChangeBadge({ change }: { change: ChangeKind }) {
  return (
    <Badge variant={CHANGE_VARIANT[change]} size="sm" dot>
      {change === 'added' ? 'Added' : change === 'removed' ? 'Removed' : 'Changed'}
    </Badge>
  );
}

export function ManifestDiffPanel({
  versions,
  baseId,
  targetId,
  onBaseChange,
  onTargetChange,
}: ManifestDiffPanelProps) {
  const base = versionById(versions, baseId);
  const target = versionById(versions, targetId);

  const options = React.useMemo(
    () =>
      [...versions].reverse().map((v) => ({
        value: String(v.id),
        label: `${versionLabel(v)} · ${formatDate(String(v.createdAt))}`,
      })),
    [versions]
  );

  const diff = React.useMemo(
    () => (base && target ? diffManifests(base.manifest, target.manifest) : null),
    [base, target]
  );

  return (
    <SectionCard
      icon={<GitCompareArrows />}
      title={<WrappingTitle>Compare two versions</WrappingTitle>}
      description="Both sides are immutable snapshots, so this comparison is reproducible: the same pair always yields the same diff."
      provenance="executed"
      provenanceDetail="Computed in your browser from the two embedded manifests."
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
          <Select
            label="Base"
            options={options}
            value={baseId ? String(baseId) : ''}
            onChange={(e) => onBaseChange(e.target.value)}
            selectSize="sm"
          />
          <span
            aria-hidden="true"
            className="hidden items-center justify-center pb-2 text-ink-subtle sm:flex"
          >
            <ArrowRight className="size-4" />
          </span>
          <Select
            label="Compared with"
            options={options}
            value={targetId ? String(targetId) : ''}
            onChange={(e) => onTargetChange(e.target.value)}
            selectSize="sm"
          />
        </div>

        {base && target ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
            <HashChip value={String(base.manifestHash)} chars={12} label="base manifest hash" />
            <ArrowRight aria-hidden="true" className="size-3.5" />
            <HashChip
              value={String(target.manifestHash)}
              chars={12}
              label="compared manifest hash"
            />
          </div>
        ) : null}

        {!base || !target ? (
          <EmptyState
            icon={<GitCompareArrows />}
            size="sm"
            title="Pick two versions"
            description="Choose a base and a version to compare it with. Only one version exists in a freshly seeded workspace, so there is nothing to compare until a patch compiles a candidate."
          />
        ) : base.id === target.id ? (
          <EmptyState
            icon={<GitCompareArrows />}
            size="sm"
            title="Same version on both sides"
            description="A version compared with itself has no differences by construction — the manifest hash is the same value."
          />
        ) : !diff || !diff.hasChanges ? (
          <EmptyState
            icon={<GitCompareArrows />}
            size="sm"
            title="No behaviour difference"
            description="These two manifests differ in no article binding, fact snapshot or product snapshot. Whatever else changed between them cannot change what a shopper is told."
          />
        ) : (
          <DiffBody diff={diff} />
        )}
      </div>
    </SectionCard>
  );
}

function DiffBody({ diff }: { diff: NonNullable<ReturnType<typeof diffManifests>> }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <CountChip label="articles" items={diff.articles.map((a) => a.change)} />
        <CountChip label="facts" items={diff.facts.map((f) => f.change)} />
        <CountChip label="products" items={diff.products.map((p) => p.change)} />
      </div>

      {diff.articles.length > 0 ? (
        <DiffGroup
          title="Articles"
          caption="An article is a binding of a reviewed template to fact keys — never prose."
        >
          <TableScroll className="max-h-[26rem]">
            <Table density="compact">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Change</TableHeaderCell>
                  <TableHeaderCell className="min-w-[14rem]">Article</TableHeaderCell>
                  <TableHeaderCell className="min-w-[18rem]">What changed</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {diff.articles.map((a) => (
                  <TableRow key={String(a.articleId)}>
                    <TableCell nowrap>
                      <ChangeBadge change={a.change} />
                    </TableCell>
                    <TableCell>
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="break-words text-ink">
                          {(a.after ?? a.before)?.title ?? String(a.articleId)}
                        </span>
                        <span className="font-mono text-[0.6875rem] text-ink-subtle">
                          topic {(a.after ?? a.before)?.topic ?? '—'} · template{' '}
                          {String(a.templateAfter ?? a.templateBefore ?? '—')}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="flex min-w-0 flex-col gap-1.5">
                        <span className="text-[0.8125rem] leading-relaxed text-ink-muted">
                          {a.summary}
                        </span>
                        {a.bindingChanges.length > 0 ? (
                          <ul className="flex flex-col gap-0.5">
                            {a.bindingChanges.map((b) => (
                              <li
                                key={String(b.slot)}
                                className="font-mono text-[0.6875rem] text-ink-subtle"
                              >
                                {String(b.slot)}: {b.before === null ? '∅' : String(b.before)} →{' '}
                                {b.after === null ? '∅' : String(b.after)}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </DiffGroup>
      ) : null}

      {diff.facts.length > 0 ? (
        <DiffGroup
          title="Facts"
          caption="Compared by key, taking the highest embedded revision on each side. This is the change a shopper will hear."
        >
          <TableScroll className="max-h-[26rem]">
            <Table density="compact">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Change</TableHeaderCell>
                  <TableHeaderCell className="min-w-[10rem]">Fact key</TableHeaderCell>
                  <TableHeaderCell className="min-w-[9rem]">Before</TableHeaderCell>
                  <TableHeaderCell className="min-w-[9rem]">After</TableHeaderCell>
                  <TableHeaderCell className="min-w-[14rem]">Provenance after</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {diff.facts.map((f) => (
                  <TableRow key={String(f.key)}>
                    <TableCell nowrap>
                      <ChangeBadge change={f.change} />
                    </TableCell>
                    <TableCell>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <code className="break-all font-mono text-xs text-ink">
                          {String(f.key)}
                        </code>
                        <span className="tabular text-[0.6875rem] text-ink-subtle">
                          rev {f.before?.revision ?? '—'} → {f.after?.revision ?? '—'}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          'break-words text-[0.8125rem]',
                          f.valueBefore === null ? 'text-ink-subtle' : 'text-ink-muted'
                        )}
                      >
                        {f.valueBefore ?? 'not present'}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          'break-words text-[0.8125rem] font-medium',
                          f.valueAfter === null ? 'text-ink-subtle' : 'text-ink'
                        )}
                      >
                        {f.valueAfter ?? 'removed'}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="break-words text-xs text-ink-muted">
                          {f.provenanceAfter ?? '—'}
                        </span>
                        {f.provenanceBefore && f.provenanceBefore !== f.provenanceAfter ? (
                          <span className="break-words text-[0.6875rem] text-ink-subtle">
                            was: {f.provenanceBefore}
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </DiffGroup>
      ) : null}

      {diff.products.length > 0 ? (
        <DiffGroup
          title="Products"
          caption="Price and stock are commerce claims, so they are pinned by revision and content hash inside the manifest."
        >
          <TableScroll className="max-h-[22rem]">
            <Table density="compact">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Change</TableHeaderCell>
                  <TableHeaderCell className="min-w-[8rem]">SKU</TableHeaderCell>
                  <TableHeaderCell className="min-w-[18rem]">What changed</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {diff.products.map((p) => (
                  <TableRow key={String(p.productId)}>
                    <TableCell nowrap>
                      <ChangeBadge change={p.change} />
                    </TableCell>
                    <TableCell nowrap>
                      <code className="font-mono text-xs text-ink">
                        {(p.after ?? p.before)?.sku ?? String(p.productId)}
                      </code>
                    </TableCell>
                    <TableCell>
                      <span className="break-words text-[0.8125rem] leading-relaxed text-ink-muted">
                        {p.summary}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </DiffGroup>
      ) : null}
    </div>
  );
}

function DiffGroup({
  title,
  caption,
  children,
}: {
  title: string;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="text-[0.8125rem] font-semibold tracking-tight text-ink">{title}</h3>
      <p className="text-xs leading-relaxed text-ink-subtle">{caption}</p>
      {children}
    </section>
  );
}

function CountChip({ label, items }: { label: string; items: ChangeKind[] }) {
  const added = items.filter((c) => c === 'added').length;
  const changed = items.filter((c) => c === 'changed').length;
  const removed = items.filter((c) => c === 'removed').length;
  if (items.length === 0) {
    return (
      <Badge variant="outline" size="md">
        No {label} changed
      </Badge>
    );
  }
  const parts = [
    added > 0 ? `${added} added` : null,
    changed > 0 ? `${changed} changed` : null,
    removed > 0 ? `${removed} removed` : null,
  ].filter(Boolean);
  return (
    <Badge variant="accent" size="md" className="tabular">
      {label}: {parts.join(' · ')}
    </Badge>
  );
}
