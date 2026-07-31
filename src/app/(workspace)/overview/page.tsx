import type { Metadata } from 'next';
import { HardHat, Radar } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

export const metadata: Metadata = {
  title: 'Overview',
  description: 'What the bot is failing at right now, and what is queued to fix it.',
};

/**
 * PLACEHOLDER. Replace the body below with the real feature; keep the
 * <PageHeader> contract (title / description / actions / provenance) so the
 * workspace keeps a single rhythm across pages.
 */
export default function OverviewPage() {
  return (
    <>
      <PageHeader
        eyebrow={<><Radar aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />Workspace</>}
        title="Overview"
        description="What the bot is failing at right now, and what is queued to fix it."
      />
      <EmptyState
        icon={<HardHat />}
        title="Overview is under construction"
        description="The overview dashboard — failure volume, top clusters, patch pipeline and deployment posture — is being built by the analytics team."
        footnote="This page is a placeholder shipped with the app shell. Nothing here is computed yet, so nothing here is labelled Executed."
      />
    </>
  );
}
