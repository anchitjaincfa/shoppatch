import type { Metadata } from 'next';
import { HardHat, Library } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

export const metadata: Metadata = {
  title: 'Knowledge',
  description: 'Attested policy facts, approved copy and the articles compiled from them.',
};

/**
 * PLACEHOLDER. Replace the body below with the real feature; keep the
 * <PageHeader> contract (title / description / actions / provenance) so the
 * workspace keeps a single rhythm across pages.
 */
export default function KnowledgePage() {
  return (
    <>
      <PageHeader
        eyebrow={<><Library aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />Workspace</>}
        title="Knowledge"
        description="Attested policy facts, approved copy and the articles compiled from them."
      />
      <EmptyState
        icon={<HardHat />}
        title="Knowledge is under construction"
        description="The fact ledger, provenance sources, revocation overlay and compiled article previews are being built by the knowledge team."
        footnote="This page is a placeholder shipped with the app shell. Nothing here is computed yet, so nothing here is labelled Executed."
      />
    </>
  );
}
