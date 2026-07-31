import type { Metadata } from 'next';
import { HardHat, GitPullRequest } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

export const metadata: Metadata = {
  title: 'Patches',
  description: 'Proposed knowledge changes awaiting facts, evaluation and approval.',
};

/**
 * PLACEHOLDER. Replace the body below with the real feature; keep the
 * <PageHeader> contract (title / description / actions / provenance) so the
 * workspace keeps a single rhythm across pages.
 */
export default function PatchesPage() {
  return (
    <>
      <PageHeader
        eyebrow={<><GitPullRequest aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />Workspace</>}
        title="Patches"
        description="Proposed knowledge changes awaiting facts, evaluation and approval."
      />
      <EmptyState
        icon={<HardHat />}
        title="Patches is under construction"
        description="The patch queue — evidence, required facts, compiled diff, evaluation result and the merchant approval step — is being built by the authoring team."
        footnote="This page is a placeholder shipped with the app shell. Nothing here is computed yet, so nothing here is labelled Executed."
      />
    </>
  );
}
