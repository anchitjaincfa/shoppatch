'use client';

import * as React from 'react';
import { GitMerge, RefreshCw, XCircle } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import type { OpErrorCode } from '@/core/types';

export interface OpFailure {
  code: OpErrorCode;
  message: string;
}

const TITLES: Record<OpErrorCode, string> = {
  conflict: 'Someone else changed this first',
  precondition_failed: 'A precondition no longer holds',
  forbidden: 'Your role cannot do this',
  not_found: 'That record is gone',
  invalid: 'That input was refused',
  blocked_by_regression: 'Blocked: a scenario regressed',
  missing_required_facts: 'Missing authorized facts',
  immutable: 'That record is immutable',
};

export interface ConflictActions {
  /** Re-read the patch from the freshest snapshot and continue from there. */
  onReread: () => void;
  /** Draft a new patch from the same cluster, against what is live now. */
  onRebase?: () => void;
  /** Leave this patch where it is and go back to the queue. */
  onAbandon: () => void;
  rebaseDisabled?: boolean;
}

/**
 * Renders a failed OpResult honestly.
 *
 * A 'conflict' is a real conflict — the store's compare-and-swap refused because the record
 * moved underneath us. The only options offered are the ones the domain actually supports:
 * re-read, rebase onto what is live, or walk away. There is deliberately no "continue
 * anyway": there is nothing to continue, because no write happened.
 */
export function OpFeedback({
  failure,
  onDismiss,
  conflict,
}: {
  failure: OpFailure | null;
  onDismiss?: () => void;
  conflict?: ConflictActions;
}) {
  if (!failure) return null;

  if (failure.code === 'conflict' && conflict) {
    return (
      <Alert
        tone="danger"
        title={TITLES.conflict}
        onDismiss={onDismiss}
        action={
          <>
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<RefreshCw />}
              onClick={conflict.onReread}
            >
              Re-read this patch
            </Button>
            {conflict.onRebase ? (
              <Button
                size="sm"
                variant="secondary"
                leadingIcon={<GitMerge />}
                onClick={conflict.onRebase}
                disabled={conflict.rebaseDisabled}
              >
                Rebase: draft again from the cluster
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={<XCircle />}
              onClick={conflict.onAbandon}
            >
              Abandon and go back
            </Button>
          </>
        }
      >
        <p>{failure.message}</p>
        <p className="mt-1.5 text-xs text-ink-subtle">
          Nothing was written. Re-reading shows you the version that won; rebasing starts a
          fresh patch against what is live now. There is no “apply anyway” — the compare-and-swap
          that refused is the same one that keeps two people from silently overwriting each
          other.
        </p>
      </Alert>
    );
  }

  return (
    <Alert tone="danger" title={TITLES[failure.code]} onDismiss={onDismiss}>
      <p className="break-words">{failure.message}</p>
      <p className="mt-1 font-mono text-xs text-ink-subtle">code: {failure.code}</p>
    </Alert>
  );
}
