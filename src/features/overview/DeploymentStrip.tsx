'use client';

/**
 * The first thing on the landing screen: what is deployed.
 *
 * It answers the question in one line — which immutable version is live, what posture the
 * deployment is in, which generation it is on, and when it last changed and by whom — then
 * hands off to the release console rather than duplicating it.
 */

import * as React from 'react';
import Link from 'next/link';
import { ArrowUpRight, Rocket } from 'lucide-react';
import { buttonStyles } from '@/components/ui/button-styles';
import { NAV } from '@/components/shell/nav';
import type { BrainVersion, Deployment } from '@/core/types';
import { formatRelativeTime, formatTimestamp } from '@/lib/workspace/format';
import { HashChip, PostureBadge } from '@/features/deployments/atoms';
import { actorName, versionLabel } from '@/features/deployments/lib/model';

const DEPLOYMENTS_HREF = NAV.find((n) => n.label === 'Deployments')?.href ?? '/deployments';

export interface DeploymentStripProps {
  deployment: Deployment;
  version: BrainVersion | null;
  now: number;
}

export function DeploymentStrip({ deployment, version, now }: DeploymentStripProps) {
  return (
    <section
      aria-label="Deployment status"
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface px-4 py-4 shadow-xs sm:px-5 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            <Rocket aria-hidden="true" className="size-3.5 text-ink-subtle" />
            Live version
          </span>
          <PostureBadge posture={deployment.posture} size="sm" />
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="min-w-0 break-words text-base font-semibold tracking-tight text-ink">
            {versionLabel(version)}
          </h2>
          {version ? (
            <HashChip value={String(version.manifestHash)} chars={10} label="manifest hash" />
          ) : null}
          <span className="tabular rounded-md border border-line bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-medium text-ink-muted">
            generation {deployment.generation}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-ink-subtle">
          Last changed {formatRelativeTime(String(deployment.updatedAt), now)} by{' '}
          {actorName(String(deployment.updatedBy))} ·{' '}
          <span className="tabular">{formatTimestamp(String(deployment.updatedAt))}</span>
        </p>
      </div>

      <Link
        href={DEPLOYMENTS_HREF}
        className={buttonStyles('secondary', 'sm', 'shrink-0 self-start lg:self-auto')}
      >
        Open the release console
        <ArrowUpRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}
