import type { Metadata } from 'next';
import { KnowledgeWorkspace } from '@/features/knowledge/KnowledgeWorkspace';
import { WorkspaceBoundary } from '@/features/knowledge/WorkspaceBoundary';

export const metadata: Metadata = {
  title: 'Knowledge',
  description: 'Attested policy facts, approved copy and the articles compiled from them.',
};

/**
 * Client-only by construction: the ledger lives in IndexedDB, which does not exist during SSR,
 * so the provider renders a loading phase on the server and hydrates into the real data.
 */
export default function KnowledgePage() {
  return (
    <WorkspaceBoundary>
      <KnowledgeWorkspace />
    </WorkspaceBoundary>
  );
}
