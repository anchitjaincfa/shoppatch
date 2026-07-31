import type { Metadata } from 'next';
import { HardHat, FlaskConical } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

export const metadata: Metadata = {
  title: 'Tests',
  description: 'Regression suites and scenario runs that gate every promotion.',
};

/**
 * PLACEHOLDER. Replace the body below with the real feature; keep the
 * <PageHeader> contract (title / description / actions / provenance) so the
 * workspace keeps a single rhythm across pages.
 */
export default function TestsPage() {
  return (
    <>
      <PageHeader
        eyebrow={<><FlaskConical aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />Workspace</>}
        title="Tests"
        description="Regression suites and scenario runs that gate every promotion."
      />
      <EmptyState
        icon={<HardHat />}
        title="Tests is under construction"
        description="Suite versions, scenario assertions and per-run pass/fail detail — the gate a patch has to clear before it can ship — are being built by the evaluation team."
        footnote="This page is a placeholder shipped with the app shell. Nothing here is computed yet, so nothing here is labelled Executed."
      />
    </>
  );
}
