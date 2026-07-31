'use client';

/**
 * The last few things that happened, from the audit log.
 *
 * Compact on purpose: this is a landing-screen glance, not the audit surface. The full log,
 * with the honest caveat about what a browser-local audit trail is and is not, lives on
 * Deployments.
 */

import * as React from 'react';
import Link from 'next/link';
import { Activity } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { NAV } from '@/components/shell/nav';
import { SectionCard } from '@/components/shell/SectionCard';
import type { AuditEvent } from '@/core/types';
import { formatRelativeTime, formatTimestamp, humanizeAction } from '@/lib/workspace/format';
import { actorName } from '@/features/deployments/lib/model';

const DEPLOYMENTS_HREF = NAV.find((n) => n.label === 'Deployments')?.href ?? '/deployments';

export function RecentActivity({ events, now }: { events: AuditEvent[]; now: number }) {
  return (
    <SectionCard
      icon={<Activity />}
      title="Recent activity"
      description="The newest rows the store wrote, in order."
      provenance="executed"
      provenanceDetail="Read from the audit table in this browser's workspace store."
      footer={
        <span>
          A workflow demonstration stored on this device — not tamper-proof or
          compliance-grade.{' '}
          <Link
            href={DEPLOYMENTS_HREF}
            className="text-accent-soft-ink underline underline-offset-2"
          >
            See the full log
          </Link>
          .
        </span>
      }
      flush
    >
      {events.length === 0 ? (
        <div className="px-5 py-4">
          <EmptyState
            size="sm"
            icon={<Activity />}
            title="Nothing recorded yet"
            description="The store writes a row for every mutation it accepts. None have happened in this workspace."
          />
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {events.map((event) => (
            <li
              key={event.id}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2.5"
            >
              <Badge variant="outline" size="sm" className="shrink-0">
                {humanizeAction(event.action)}
              </Badge>
              <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-ink-muted">
                {event.objectType}
                <span className="mx-1.5 text-ink-subtle" aria-hidden="true">
                  ·
                </span>
                <span className="text-ink-subtle">{actorName(String(event.actor))}</span>
              </span>
              <span
                className="tabular shrink-0 text-xs text-ink-subtle"
                title={formatTimestamp(String(event.createdAt))}
              >
                {formatRelativeTime(String(event.createdAt), now)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
