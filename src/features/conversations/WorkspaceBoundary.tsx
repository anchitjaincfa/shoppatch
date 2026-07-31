'use client';

/**
 * Mounts the workspace provider only if one is not already above us.
 *
 * The workspace layout is shared with the other surfaces, so this page cannot assume it owns
 * the provider — and it must not mount a SECOND one if the layout already did, because two
 * providers means two engines bootstrapping the same IndexedDB database at once. The actor
 * control context is published by the same provider, so its absence is a reliable probe.
 */

import * as React from 'react';
import { WorkspaceProvider, useActorControl } from '@/lib/workspace/provider';

export function WorkspaceBoundary({ children }: { children: React.ReactNode }) {
  const existing = useActorControl();
  if (existing) return <>{children}</>;
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}
