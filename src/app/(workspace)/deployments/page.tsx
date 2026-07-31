import type { Metadata } from 'next';
import { HardHat, Rocket } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

export const metadata: Metadata = {
  title: 'Deployments',
  description: 'Versions, canaries, promotions and one-click rollback.',
};

/**
 * PLACEHOLDER. Replace the body below with the real feature; keep the
 * <PageHeader> contract (title / description / actions / provenance) so the
 * workspace keeps a single rhythm across pages.
 */
export default function DeploymentsPage() {
  return (
    <>
      <PageHeader
        eyebrow={<><Rocket aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />Workspace</>}
        title="Deployments"
        description="Versions, canaries, promotions and one-click rollback."
      />
      <EmptyState
        icon={<HardHat />}
        title="Deployments is under construction"
        description="The version timeline, canary staging, preflight report and rollback controls are being built by the deployment team."
        footnote="This page is a placeholder shipped with the app shell. Nothing here is computed yet, so nothing here is labelled Executed."
      />
    </>
  );
}
