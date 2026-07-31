import type { Metadata } from 'next';
import { ConversationsWorkspace } from '@/features/conversations/ConversationsWorkspace';
import { WorkspaceBoundary } from '@/features/conversations/WorkspaceBoundary';

export const metadata: Metadata = {
  title: 'Conversations',
  description: 'Replayed scenario transcripts with the decision trace behind every reply.',
};

/**
 * Client-only by construction: the workspace lives in IndexedDB, which does not exist during
 * SSR, so the provider renders a loading phase on the server and hydrates into the real data.
 */
export default function ConversationsPage() {
  return (
    <WorkspaceBoundary>
      <ConversationsWorkspace />
    </WorkspaceBoundary>
  );
}
