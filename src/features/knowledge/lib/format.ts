/**
 * Human-facing formatters for the Knowledge surface.
 *
 * Two rules govern this file:
 *
 * 1. NO `Intl`, NO local timezone. These components are server-rendered and then hydrated,
 *    so any formatting that reads the ambient locale or timezone produces a hydration
 *    mismatch. Everything here is a pure function of its arguments, formatted in UTC.
 *
 * 2. The ADMIN rendering of a value is deliberately allowed to be richer than the SHOPPER
 *    rendering. The shopper-visible string is produced by the trusted renderer
 *    (`formatFactValue` in core/runtime/render.ts) and nothing here may replace it — where
 *    this surface shows what a shopper would actually receive, it calls that function, not
 *    these. `describeFactValue` is for the ledger table, where "$12.00 · free over $75.00"
 *    reads better than the sentence fragment the renderer emits mid-sentence.
 */

import { formatList, formatMoney } from '@/core/runtime/render';
import type { FactValue, Iso8601, Provenance } from '@/core/types';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** `2026-06-11` → `11 Jun 2026`. UTC, always. */
export function formatDate(iso: Iso8601 | string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** `11 Jun 2026, 10:22 UTC`. */
export function formatDateTime(iso: Iso8601 | string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${formatDate(iso)}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/** `1 Jun 2026 → open-ended` / `1 Jun 2026 → 12 Jul 2026`. */
export function formatEffectiveRange(from: Iso8601, to: Iso8601 | null): string {
  return `${formatDate(from)} → ${to ? formatDate(to) : 'open-ended'}`;
}

/**
 * Admin rendering of a FactValue.
 *
 * Countries become a readable list, a window becomes "30 days", a fee becomes "$12.00".
 * Money and list joining reuse the renderer's own helpers so the admin table and the
 * shopper sentence can never disagree about what `1895` cents is.
 */
export function describeFactValue(value: FactValue): string {
  switch (value.type) {
    case 'countries': {
      const included =
        value.included.length === 0 ? 'no destinations listed' : formatList(value.included);
      if (value.excluded.length === 0) return included;
      return `${included} — excluding ${formatList(value.excluded)}`;
    }
    case 'window':
      return value.days === 1 ? '1 day' : `${value.days} days`;
    case 'fee': {
      const amount = value.amountCents === 0 ? 'Free' : formatMoney(value.amountCents, value.currency);
      if (value.freeAboveCents === undefined) return amount;
      return `${amount} · free over ${formatMoney(value.freeAboveCents, value.currency)}`;
    }
    case 'duration':
      return value.minDays === value.maxDays
        ? `${value.minDays} days`
        : `${value.minDays}–${value.maxDays} days`;
    case 'boolean':
      return value.value ? 'Yes' : 'No';
    case 'text':
      return value.value;
  }
}

export const FACT_VALUE_TYPE_LABEL: Record<FactValue['type'], string> = {
  countries: 'Country list',
  window: 'Window',
  fee: 'Fee',
  duration: 'Duration',
  boolean: 'Boolean',
  text: 'Short prose',
};

export const PROVENANCE_KIND_LABEL: Record<Provenance['kind'], string> = {
  approved_document: 'Approved document',
  commerce_record: 'Commerce record',
  merchant_attestation: 'Merchant attestation',
  unknown: 'Unknown',
};

export interface ProvenanceDescription {
  kind: Provenance['kind'];
  label: string;
  /** The pointer into the source — document section, record ref, or the attestation note. */
  reference: string;
  /** Who put their name on it, when we know. */
  attestedBy: string | null;
  attestedAt: Iso8601 | null;
  sourceId: string | null;
}

export function describeProvenance(p: Provenance): ProvenanceDescription {
  switch (p.kind) {
    case 'approved_document':
      return {
        kind: p.kind,
        label: PROVENANCE_KIND_LABEL[p.kind],
        reference: p.documentRef,
        attestedBy: null,
        attestedAt: null,
        sourceId: String(p.sourceId),
      };
    case 'commerce_record':
      return {
        kind: p.kind,
        label: PROVENANCE_KIND_LABEL[p.kind],
        reference: p.recordRef,
        attestedBy: null,
        attestedAt: null,
        sourceId: String(p.sourceId),
      };
    case 'merchant_attestation':
      return {
        kind: p.kind,
        label: PROVENANCE_KIND_LABEL[p.kind],
        reference: p.note,
        attestedBy: String(p.attestedBy),
        attestedAt: p.attestedAt,
        sourceId: null,
      };
    case 'unknown':
      return {
        kind: p.kind,
        label: PROVENANCE_KIND_LABEL[p.kind],
        reference: 'No authority recorded — this fact cannot be approved.',
        attestedBy: null,
        attestedAt: null,
        sourceId: null,
      };
  }
}

/** `an.actor_id` → `Actor id` is wrong; ids are shown verbatim but tidied of their prefix. */
export function actorLabel(actorId: string): string {
  const tail = actorId.includes('.') ? actorId.slice(actorId.indexOf('.') + 1) : actorId;
  return tail.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Compact integer with thousands separators, without touching the ambient locale. */
export function formatCount(n: number): string {
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(Math.trunc(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** `10.5|11|11.5` → `10.5, 11, 11.5`. Product attributes use pipe-delimited closed lists. */
export function formatAttributeValue(raw: string): string {
  return raw.includes('|') ? raw.split('|').join(', ') : raw.replace(/_/g, ' ');
}

export function formatAttributeName(raw: string): string {
  return raw.replace(/_/g, ' ');
}
