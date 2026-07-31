import type { Metadata } from 'next';
import { OverviewScreen } from '@/features/overview';

export const metadata: Metadata = {
  title: 'Overview',
  description: 'What the bot is failing at right now, and what is queued to fix it.',
};

/**
 * Server shell only: metadata here, everything else in the client screen. The workspace lives
 * in IndexedDB, so nothing on this route can be rendered on the server.
 */
export default function OverviewPage() {
  return <OverviewScreen />;
}
