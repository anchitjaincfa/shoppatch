import type { Metadata } from 'next';
import { TestsSurface } from '@/features/tests/TestsSurface';

export const metadata: Metadata = {
  title: 'Tests',
  description: 'Regression suites and scenario runs that gate every promotion.',
};

/**
 * The route is a shell: metadata lives here, everything else in the client surface, because
 * eval runs are read from (and executed against) the browser-local workspace store.
 */
export default function TestsPage() {
  return <TestsSurface />;
}
