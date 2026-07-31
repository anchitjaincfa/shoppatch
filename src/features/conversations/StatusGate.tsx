'use client';

/**
 * Loading, seeding and failure states for a surface that reads the workspace.
 *
 * The demo seeds ~55 conversations through the real runtime on first visit, which takes long
 * enough to be worth narrating. Saying what is happening is also the honest thing: the delay
 * is the runtime executing, not a spinner pretending to be busy.
 */

import * as React from 'react';
import { DatabaseZap, TriangleAlert } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton';
import type { WorkspaceStatus } from '@/lib/workspace/contract';

export function StatusGate({ status }: { status: WorkspaceStatus }) {
  if (status.phase === 'error') {
    return (
      <Alert tone="danger" title="The local workspace could not be opened" icon={<TriangleAlert />}>
        {status.message}
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="flex items-start gap-3 rounded-lg border border-line bg-surface-2 px-4 py-3">
        <DatabaseZap aria-hidden="true" className="mt-px size-[1.05rem] shrink-0 text-ink-subtle" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">
            {status.phase === 'seeding' ? 'Building the workspace' : 'Opening the workspace'}
          </p>
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-muted">
            {status.phase === 'seeding'
              ? status.detail
              : 'Reading the local demo database. Nothing leaves your browser.'}
          </p>
        </div>
      </div>
      <Skeleton shape="block" className="h-40 w-full" />
      <SkeletonText lines={3} />
      <Skeleton shape="block" className="h-64 w-full" />
    </div>
  );
}
