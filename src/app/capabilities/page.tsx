import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, CircleDashed, Cpu, Grid3x3, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/shell/PageHeader';
import { ProvenanceBadge, ProvenanceNote } from '@/components/shell/ProvenanceBadge';
import { SectionCard } from '@/components/shell/SectionCard';
import { Wordmark } from '@/components/shell/Wordmark';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { buttonStyles } from '@/components/ui/button-styles';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/Table';

export const metadata: Metadata = {
  title: 'Capability matrix',
  description:
    'Exactly which write-back targets ShopPatch executes today, and which are designed but not built.',
};

type State = 'executed' | 'planned';

const OPERATIONS = [
  { key: 'read', label: 'Read knowledge', hint: 'Enumerate existing answers, macros or articles.' },
  { key: 'write', label: 'Write back', hint: 'Create or update an answer from an approved patch.' },
  { key: 'version', label: 'Version', hint: 'Produce an immutable, content-hashed revision.' },
  { key: 'preview', label: 'Preview', hint: 'Render the candidate without exposing it to shoppers.' },
  { key: 'promote', label: 'Promote', hint: 'Move the candidate to live behind a preflight check.' },
  { key: 'rollback', label: 'Roll back', hint: 'Restore the previous version in one action.' },
] as const;

type OperationKey = (typeof OPERATIONS)[number]['key'];

interface Target {
  name: string;
  kind: string;
  state: State;
  ops: Record<OperationKey, State>;
  note: string;
}

const ALL_EXECUTED: Record<OperationKey, State> = {
  read: 'executed',
  write: 'executed',
  version: 'executed',
  preview: 'executed',
  promote: 'executed',
  rollback: 'executed',
};

const ALL_PLANNED: Record<OperationKey, State> = {
  read: 'planned',
  write: 'planned',
  version: 'planned',
  preview: 'planned',
  promote: 'planned',
  rollback: 'planned',
};

const TARGETS: Target[] = [
  {
    name: 'Northwind bot (built-in)',
    kind: 'First-party runtime',
    state: 'executed',
    ops: ALL_EXECUTED,
    note: 'The demo storefront bot. Knowledge lives in the local store, so every operation is a real transaction against a real version pointer — including the compare-and-swap that makes promotion safe.',
  },
  {
    name: 'Gorgias',
    kind: 'Helpdesk macros',
    state: 'planned',
    ops: ALL_PLANNED,
    note: 'Macro create/update exists in the API, but macros carry no revision token, so a read-after-write verification pass and a locally stored compensating revert are required.',
  },
  {
    name: 'Intercom',
    kind: 'Help center + Fin',
    state: 'planned',
    ops: ALL_PLANNED,
    note: 'Articles version server-side, but Fin resolves answers from its own index. Promotion is not complete until re-indexing is confirmed, which needs an explicit readiness poll.',
  },
  {
    name: 'Zendesk',
    kind: 'Guide articles',
    state: 'planned',
    ops: ALL_PLANNED,
    note: 'Guide exposes article translations and drafts, which maps cleanly to preview. Rollback must republish a stored prior body rather than assume an undo endpoint.',
  },
  {
    name: 'Shopify',
    kind: 'Policy + metafields',
    state: 'planned',
    ops: ALL_PLANNED,
    note: 'Store policies and metafields are authoritative commerce records. Writes must be idempotency-keyed and reconciled against the record the fact was attested from.',
  },
  {
    name: 'Tidio',
    kind: 'Chat flows',
    state: 'planned',
    ops: ALL_PLANNED,
    note: 'Flow nodes are structured but not content-addressed. A hash of the exported flow is the only reliable way to detect drift between promotions.',
  },
];

function Cell({ state, op, target }: { state: State; op: string; target: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {state === 'executed' ? (
        <Cpu aria-hidden="true" className="size-4 text-ok" />
      ) : (
        <CircleDashed aria-hidden="true" className="size-4 text-ink-subtle" />
      )}
      <span className="sr-only">{`${op} for ${target}: ${
        state === 'executed' ? 'executed' : 'planned'
      }`}</span>
      <span aria-hidden="true" className="text-xs text-ink-muted">
        {state === 'executed' ? 'Executed' : 'Planned'}
      </span>
    </span>
  );
}

export default function CapabilitiesPage() {
  return (
    <div className="min-h-dvh bg-canvas">
      <div className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          >
            <Wordmark />
          </Link>
          <Link
            href="/overview"
            className={buttonStyles('secondary', 'sm', 'ml-auto')}
          >
            Open the live demo
          </Link>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
        <PageHeader
          eyebrow={
            <>
              <Grid3x3 aria-hidden="true" className="mr-1.5 inline size-3.5 align-[-2px]" />
              Reference
            </>
          }
          title="Capability matrix"
          description="One table, no marketing adjectives: what ShopPatch actually performs today, and what is designed but not built. Anything not marked Executed has never run."
          actions={
            <Link href="/overview" className={buttonStyles('primary', 'md')}>
              Open the live demo
            </Link>
          }
        />

        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <ProvenanceBadge tier="executed" size="md" detail="Runs in this browser, against the local store." />
            <ProvenanceBadge tier="planned" size="md" detail="No adapter code ships in this build." />
          </div>

          <SectionCard
            title="Write-back targets"
            description="A target is only Executed when ShopPatch can complete the whole loop against it — not merely call an endpoint."
            flush
          >
            <TableScroll className="rounded-none border-0">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell className="min-w-[14rem]">Target</TableHeaderCell>
                    {OPERATIONS.map((op) => (
                      <TableHeaderCell key={op.key} className="min-w-[9rem]">
                        {op.label}
                      </TableHeaderCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {TARGETS.map((t) => (
                    <TableRow key={t.name}>
                      <TableCell>
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="font-medium text-ink">{t.name}</span>
                          <span className="text-xs text-ink-subtle">{t.kind}</span>
                        </div>
                      </TableCell>
                      {OPERATIONS.map((op) => (
                        <TableCell key={op.key} nowrap>
                          <Cell state={t.ops[op.key]} op={op.label} target={t.name} />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableScroll>
          </SectionCard>

          <Alert
            tone="warn"
            title="What an external adapter has to prove before it can be marked Executed"
            icon={<ShieldAlert />}
          >
            <p>
              Every platform below stores knowledge differently, and none of them give us the
              guarantees the built-in bot does for free. Before any of these move out of{' '}
              <em>Planned</em>, an adapter has to demonstrate three things:
            </p>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
              <li>
                <strong className="font-semibold text-ink">Per-platform revision checks.</strong>{' '}
                We must be able to detect that the live answer is still the one we last promoted.
                If a human edited it in the vendor UI, promotion has to stop, not overwrite.
              </li>
              <li>
                <strong className="font-semibold text-ink">Read-after-write verification.</strong>{' '}
                A 200 response is not proof. The adapter re-reads the record and compares its hash
                to the compiled candidate before the deployment is recorded as promoted.
              </li>
              <li>
                <strong className="font-semibold text-ink">Compensating rollback.</strong> Most of
                these APIs have no undo. Rollback means storing the prior body ourselves and
                re-writing it — and proving that re-write landed, by the same verification path.
              </li>
            </ul>
          </Alert>

          <SectionCard
            title="Per-target notes"
            description="Why each one is where it is."
            flush
          >
            <ul className="divide-y divide-line">
              {TARGETS.map((t) => (
                <li key={t.name} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:gap-4">
                  <div className="flex shrink-0 items-center gap-2 sm:w-56">
                    <span className="text-sm font-medium text-ink">{t.name}</span>
                    <Badge tone={t.state === 'executed' ? 'executed' : 'planned'} uppercase>
                      {t.state === 'executed' ? 'Executed' : 'Planned'}
                    </Badge>
                  </div>
                  <p className="min-w-0 text-sm leading-relaxed text-ink-muted">{t.note}</p>
                </li>
              ))}
            </ul>
          </SectionCard>

          <ProvenanceNote
            tier="scenario"
            detail="The demo storefront, its catalogue and its shopper transcripts are a labelled synthetic dataset."
          />

          <div>
            <Link href="/" className={buttonStyles('ghost', 'md')}>
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to the overview of what ShopPatch does
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
