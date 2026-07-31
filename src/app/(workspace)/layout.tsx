import type { Metadata } from 'next';
import { WorkspaceProvider } from '@/lib/workspace/provider';
import { WorkspaceChrome } from './chrome';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * The provider must wrap the shell, not sit beside it: the shell's "Reset demo" control and
 * every feature surface below it read the same context.
 *
 * The workspace lives entirely in the visitor's browser (IndexedDB), so none of this can run
 * during prerender. `WorkspaceProvider` therefore reports `status.phase === 'loading'` on the
 * server and only touches storage in an effect — which is what lets these routes stay
 * statically prerenderable while remaining fully interactive.
 */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <WorkspaceChrome>{children}</WorkspaceChrome>
    </WorkspaceProvider>
  );
}
