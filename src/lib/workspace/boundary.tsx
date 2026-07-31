'use client';

/**
 * Mounts the workspace provider only if one is not already above.
 *
 * The six surfaces share `(workspace)/layout.tsx`, which provides the workspace. A surface
 * that mounts its own provider unconditionally would therefore create a SECOND engine
 * bootstrapping the SAME IndexedDB database concurrently — two seed writes racing, two sets
 * of ids, and a UI reading whichever won. `useActorControl()` is published by the same
 * provider, so its absence is a reliable probe for "nobody has mounted one yet".
 *
 * Kept as a shared component rather than copied per feature so there is one definition of
 * this rule to get right.
 */

import * as React from 'react';
import { WorkspaceProvider, useActorControl } from './provider';

export function WorkspaceBoundary({ children }: { children: React.ReactNode }) {
  const existing = useActorControl();
  if (existing) return <>{children}</>;
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}
