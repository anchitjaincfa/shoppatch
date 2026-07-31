'use client';

import * as React from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { useWorkspace } from '@/lib/workspace/provider';

/**
 * Connects the shell's demo controls to the workspace.
 *
 * Split out from the layout so the layout itself can stay a server component and keep its
 * `metadata` export — a client component cannot have one.
 */
export function WorkspaceChrome({ children }: { children: React.ReactNode }) {
  const { actions, busy } = useWorkspace();
  const [resetting, setResetting] = React.useState(false);

  const onResetDemo = React.useCallback(async () => {
    setResetting(true);
    try {
      await actions.resetDemo();
    } finally {
      setResetting(false);
    }
  }, [actions]);

  return (
    <AppShell onResetDemo={onResetDemo} resetting={resetting || busy}>
      {children}
    </AppShell>
  );
}
