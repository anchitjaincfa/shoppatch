import type { Metadata } from 'next';
import { HardHat, MessagesSquare } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

export const metadata: Metadata = {
  title: 'Conversations',
  description: 'Real shopper transcripts with the decision trace behind every reply.',
};

/**
 * PLACEHOLDER. Replace the body below with the real feature; keep the
 * <PageHeader> contract (title / description / actions / provenance) so the
 * workspace keeps a single rhythm across pages.
 */
export default function ConversationsPage() {
  return (
    <>
      <PageHeader
        eyebrow={<><MessagesSquare aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />Workspace</>}
        title="Conversations"
        description="Real shopper transcripts with the decision trace behind every reply."
      />
      <EmptyState
        icon={<HardHat />}
        title="Conversations is under construction"
        description="The transcript list and its per-turn decision inspector — retrieval candidates, slot state, guardrails and the reason code for every outcome — are being built by the runtime team."
        footnote="This page is a placeholder shipped with the app shell. Nothing here is computed yet, so nothing here is labelled Executed."
      />
    </>
  );
}
