'use client';

import * as React from 'react';
import { FileCheck2, HelpCircle, ReceiptText, UserCheck } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { cn } from '@/lib/cn';
import type { ProvenanceSource } from '@/core/types';
import {
  PROVENANCE_HELP,
  PROVENANCE_LABEL,
  type DraftErrors,
  type FactDraft,
  type ProvenanceKind,
} from './model';

const ORDER: ProvenanceKind[] = [
  'commerce_record',
  'approved_document',
  'merchant_attestation',
  'unknown',
];

const ICONS: Record<ProvenanceKind, React.ElementType> = {
  commerce_record: ReceiptText,
  approved_document: FileCheck2,
  merchant_attestation: UserCheck,
  unknown: HelpCircle,
};

export interface ProvenancePickerProps {
  idPrefix: string;
  draft: FactDraft;
  errors: DraftErrors;
  sources: readonly ProvenanceSource[];
  onChange: (patch: Partial<FactDraft>) => void;
  disabled?: boolean;
}

/**
 * Where the value came from. Four options, rendered at equal weight — because
 * "I don't know yet" is a legitimate, complete answer, not an escape hatch to be
 * hidden behind a link. Choosing it opens a policy task and the bot goes on abstaining.
 *
 * "Equal weight" is literal: the unknown option gets the same border, the same fill
 * and the same icon colour as the three that carry an answer. It is deliberately NOT
 * amber, dashed or otherwise marked as the incomplete one, because a merchant reading
 * a warning colour hears "you have not finished yet" and the product's whole reason to
 * exist is that inventing a policy to finish a flow is the failure, not stopping.
 */
export function ProvenancePicker({
  idPrefix,
  draft,
  errors,
  sources,
  onChange,
  disabled,
}: ProvenancePickerProps) {
  const kind = draft.provenanceKind;
  const eligible = sources.filter((s) =>
    kind === 'commerce_record' ? s.kind === 'commerce_record' : s.kind === 'approved_document'
  );

  return (
    <div className="flex flex-col gap-2.5">
      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-2">
        <legend className="text-[0.8125rem] font-medium text-ink">
          Where does this come from?
        </legend>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {ORDER.map((k) => {
            const Icon = ICONS[k];
            const active = kind === k;
            return (
              <label
                key={k}
                className={cn(
                  'flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 transition-colors',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                  active
                    ? 'border-accent-line bg-accent-soft'
                    : 'border-line bg-surface hover:border-line-strong'
                )}
              >
                <input
                  type="radio"
                  name={`${idPrefix}-provenance`}
                  className="sr-only"
                  checked={active}
                  onChange={() => onChange({ provenanceKind: k })}
                />
                <Icon
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 size-4 shrink-0',
                    active ? 'text-accent' : 'text-ink-subtle'
                  )}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span
                    className={cn(
                      'text-[0.8125rem] font-medium leading-tight',
                      active ? 'text-ink' : 'text-ink-muted'
                    )}
                  >
                    {PROVENANCE_LABEL[k]}
                  </span>
                  <span className="text-xs leading-relaxed text-ink-subtle">
                    {PROVENANCE_HELP[k]}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {kind === 'commerce_record' || kind === 'approved_document' ? (
        <div className="flex flex-col gap-3">
          <Select
            id={`${idPrefix}-source`}
            label={kind === 'commerce_record' ? 'Which commerce record?' : 'Which document?'}
            selectSize="sm"
            disabled={disabled}
            value={draft.sourceId}
            error={errors.sourceId}
            placeholder={
              eligible.length === 0
                ? 'No source of this kind has been added yet'
                : 'Choose a source…'
            }
            onChange={(e) => onChange({ sourceId: e.target.value })}
            options={eligible.map((s) => ({ value: String(s.id), label: s.label }))}
          />
          {draft.sourceId ? (
            <SourceDetail source={sources.find((s) => String(s.id) === draft.sourceId) ?? null} />
          ) : null}
          <Input
            id={`${idPrefix}-ref`}
            label={kind === 'commerce_record' ? 'Which rows?' : 'Which section?'}
            inputSize="sm"
            disabled={disabled}
            placeholder={
              kind === 'commerce_record' ? 'e.g. shipped_orders, intl carrier column' : 'e.g. §4.1, page 2'
            }
            value={kind === 'commerce_record' ? draft.recordRef : draft.documentRef}
            error={kind === 'commerce_record' ? errors.recordRef : errors.documentRef}
            hint="Recorded on the fact so an auditor can find it again."
            onChange={(e) =>
              onChange(
                kind === 'commerce_record'
                  ? { recordRef: e.target.value }
                  : { documentRef: e.target.value }
              )
            }
          />
        </div>
      ) : null}

      {kind === 'merchant_attestation' ? (
        <div className="flex flex-col gap-3">
          <Input
            id={`${idPrefix}-note`}
            label="What are you attesting to?"
            inputSize="sm"
            disabled={disabled}
            placeholder="e.g. confirmed with our carrier account manager on a call"
            value={draft.attestNote}
            error={errors.attestNote}
            hint="Your name and this note are stored on the fact. This is you standing behind the answer."
            onChange={(e) => onChange({ attestNote: e.target.value })}
          />
          <Input
            id={`${idPrefix}-attested-on`}
            label="Attested on"
            type="date"
            inputSize="sm"
            disabled={disabled}
            value={draft.attestedOn}
            error={errors.attestedOn}
            onChange={(e) => onChange({ attestedOn: e.target.value })}
            containerClassName="w-[11rem]"
          />
        </div>
      ) : null}

      {kind === 'unknown' ? (
        <div className="rounded-lg border border-line bg-surface-2 px-3 py-2.5">
          <p className="text-[0.8125rem] leading-relaxed text-ink">
            Saving this as unknown opens a policy task against{' '}
            <span className="font-mono text-xs">this fact key</span> and records the fact as
            unknown. The bot keeps saying it does not know — which is the accurate answer until
            somebody can confirm one.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Compiling stays blocked while any required fact is unknown. That is the intended
            outcome of this choice rather than an error to clear: you decided not to guess, and
            nothing is lost — authorize a value here whenever someone can confirm it.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function SourceDetail({ source }: { source: ProvenanceSource | null }) {
  if (!source) return null;
  return (
    <details className="rounded-md border border-line bg-surface-2 px-3 py-2">
      <summary className="cursor-pointer text-xs font-medium text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        What this source says
      </summary>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{source.detail}</p>
    </details>
  );
}
