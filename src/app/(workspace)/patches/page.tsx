import type { Metadata } from 'next';
import { PatchesSurface } from '@/features/patches/PatchesSurface';

export const metadata: Metadata = {
  title: 'Patches',
  description: 'Proposed knowledge changes awaiting facts, evaluation and approval.',
};

/**
 * The route is a shell: metadata lives here, everything else in the client surface, because
 * the workspace store is IndexedDB and therefore only exists in the browser.
 */
export default function PatchesPage() {
  return <PatchesSurface />;
}
