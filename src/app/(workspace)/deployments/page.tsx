import type { Metadata } from 'next';
import { DeploymentsScreen } from '@/features/deployments';

export const metadata: Metadata = {
  title: 'Deployments',
  description: 'Versions, canaries, promotions and one-click rollback.',
};

/**
 * Server shell only: metadata here, everything else in the client screen. The workspace lives
 * in IndexedDB, so nothing on this route can be rendered on the server.
 */
export default function DeploymentsPage() {
  return <DeploymentsScreen />;
}
