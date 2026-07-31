/**
 * Manifest diff — what actually changed between the live brain and a candidate.
 *
 * PURE DATA. This module returns a structure; it renders nothing. Every entry carries both
 * sides plus a one-line plain-language `summary`, so a review UI can show "what will change"
 * without re-deriving semantics, and a merchant can read the change without reading JSON.
 *
 * Note what a diff is allowed to say and what it is not: it describes BINDINGS and FACT
 * VALUES. It never shows "the new answer text", because there is no such thing to show —
 * shopper-visible text is assembled at render time from code-owned copy blocks plus the fact
 * snapshots listed here. The summaries below are admin-facing prose about data; they are
 * never rendered to a shopper.
 */

import type {
  ArticleId,
  BrainManifest,
  FactKey,
  FactSnapshot,
  FactValue,
  KbArticle,
  ProductId,
  ProductSnapshot,
  Provenance,
  TemplateId,
  TemplateSlot,
} from '@/core/types';

export type ChangeKind = 'added' | 'changed' | 'removed';

export interface BindingChange {
  slot: TemplateSlot;
  before: FactKey | null;
  after: FactKey | null;
  summary: string;
}

export interface FieldChange {
  field: 'title' | 'topic' | 'keywords' | 'templateId';
  before: string;
  after: string;
}

export interface ArticleDiff {
  articleId: ArticleId;
  change: ChangeKind;
  before: KbArticle | null;
  after: KbArticle | null;
  templateBefore: TemplateId | null;
  templateAfter: TemplateId | null;
  fieldChanges: FieldChange[];
  bindingChanges: BindingChange[];
  summary: string;
}

export interface FactDiff {
  key: FactKey;
  change: ChangeKind;
  before: FactSnapshot | null;
  after: FactSnapshot | null;
  /** Plain-language rendering of each side, for a side-by-side cell. */
  valueBefore: string | null;
  valueAfter: string | null;
  provenanceBefore: string | null;
  provenanceAfter: string | null;
  summary: string;
}

export interface ProductDiff {
  productId: ProductId;
  change: ChangeKind;
  before: ProductSnapshot | null;
  after: ProductSnapshot | null;
  summary: string;
}

export interface ManifestDiff {
  articles: ArticleDiff[];
  facts: FactDiff[];
  products: ProductDiff[];
  /** Every summary line above, in article → fact → product order. Empty ⇒ no behaviour change. */
  summary: string[];
  hasChanges: boolean;
}

// ═══════════════════════════ plain language ═══════════════════════════

/** Admin-facing description of a fact value. Never shopper-visible. */
export function describeFactValue(value: FactValue): string {
  switch (value.type) {
    case 'countries': {
      const included =
        value.included.length > 0 ? `ships to ${value.included.join(', ')}` : 'ships nowhere';
      const excluded = value.excluded.length > 0 ? `, excluding ${value.excluded.join(', ')}` : '';
      return `${included}${excluded}`;
    }
    case 'window':
      return `${value.days} day${value.days === 1 ? '' : 's'}`;
    case 'fee': {
      const base = `${money(value.amountCents, value.currency)}`;
      return value.freeAboveCents === undefined
        ? base
        : `${base} (free above ${money(value.freeAboveCents, value.currency)})`;
    }
    case 'duration':
      return `${value.minDays}–${value.maxDays} days`;
    case 'boolean':
      return value.value ? 'yes' : 'no';
    case 'text':
      return `“${value.value}”`;
  }
}

function money(cents: number, currency: string): string {
  return `${(cents / 100).toFixed(2)} ${currency}`;
}

/** Admin-facing description of where a fact came from. */
export function describeProvenance(provenance: Provenance): string {
  switch (provenance.kind) {
    case 'commerce_record':
      return `commerce record ${provenance.recordRef} (source ${provenance.sourceId})`;
    case 'approved_document':
      return `approved document ${provenance.documentRef} (source ${provenance.sourceId})`;
    case 'merchant_attestation':
      return `attested by ${provenance.attestedBy} on ${provenance.attestedAt}${
        provenance.note ? ` — ${provenance.note}` : ''
      }`;
    case 'unknown':
      return 'unknown';
  }
}

// ═══════════════════════════ diff ═══════════════════════════

export function diffManifests(base: BrainManifest, candidate: BrainManifest): ManifestDiff {
  const articles = diffArticles(base, candidate);
  const facts = diffFacts(base, candidate);
  const products = diffProducts(base, candidate);
  const summary = [
    ...articles.map((a) => a.summary),
    ...facts.map((f) => f.summary),
    ...products.map((p) => p.summary),
  ];
  return {
    articles,
    facts,
    products,
    summary,
    hasChanges: summary.length > 0,
  };
}

function diffArticles(base: BrainManifest, candidate: BrainManifest): ArticleDiff[] {
  const beforeById = new Map(base.articles.map((a) => [String(a.id), a]));
  const afterById = new Map(candidate.articles.map((a) => [String(a.id), a]));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort(compareStr);

  const out: ArticleDiff[] = [];
  for (const id of ids) {
    const before = beforeById.get(id) ?? null;
    const after = afterById.get(id) ?? null;

    if (!before && after) {
      out.push({
        articleId: after.id,
        change: 'added',
        before: null,
        after,
        templateBefore: null,
        templateAfter: after.templateId,
        fieldChanges: [],
        bindingChanges: bindingChanges({}, after.factBindings),
        summary:
          `Added article “${after.title}” (topic ${after.topic}) bound to template ` +
          `${after.templateId}${describeBindings(after.factBindings)}.`,
      });
      continue;
    }
    if (before && !after) {
      out.push({
        articleId: before.id,
        change: 'removed',
        before,
        after: null,
        templateBefore: before.templateId,
        templateAfter: null,
        fieldChanges: [],
        bindingChanges: bindingChanges(before.factBindings, {}),
        summary: `Removed article “${before.title}” (topic ${before.topic}).`,
      });
      continue;
    }
    if (!before || !after) continue;

    const fieldChanges: FieldChange[] = [];
    if (before.title !== after.title) {
      fieldChanges.push({ field: 'title', before: before.title, after: after.title });
    }
    if (before.topic !== after.topic) {
      fieldChanges.push({ field: 'topic', before: before.topic, after: after.topic });
    }
    if (before.keywords.join(' ') !== after.keywords.join(' ')) {
      fieldChanges.push({
        field: 'keywords',
        before: before.keywords.join(', '),
        after: after.keywords.join(', '),
      });
    }
    if (before.templateId !== after.templateId) {
      fieldChanges.push({
        field: 'templateId',
        before: String(before.templateId),
        after: String(after.templateId),
      });
    }
    const bindings = bindingChanges(before.factBindings, after.factBindings);
    if (fieldChanges.length === 0 && bindings.length === 0) continue;

    const parts = [
      ...fieldChanges.map((f) => `${f.field} “${f.before}” → “${f.after}”`),
      ...bindings.map((b) => b.summary),
    ];
    out.push({
      articleId: after.id,
      change: 'changed',
      before,
      after,
      templateBefore: before.templateId,
      templateAfter: after.templateId,
      fieldChanges,
      bindingChanges: bindings,
      summary: `Changed article “${after.title}”: ${parts.join('; ')}.`,
    });
  }
  return out;
}

function bindingChanges(
  before: Record<TemplateSlot, FactKey>,
  after: Record<TemplateSlot, FactKey>
): BindingChange[] {
  const slots = [
    ...new Set([...Object.keys(before), ...Object.keys(after)]),
  ].sort(compareStr) as TemplateSlot[];
  const out: BindingChange[] = [];
  for (const slot of slots) {
    const b = before[slot] ?? null;
    const a = after[slot] ?? null;
    if (b === a) continue;
    const summary =
      b === null
        ? `slot '${slot}' now bound to fact '${a}'`
        : a === null
          ? `slot '${slot}' no longer bound (was '${b}')`
          : `slot '${slot}' rebound from '${b}' to '${a}'`;
    out.push({ slot, before: b, after: a, summary });
  }
  return out;
}

function describeBindings(bindings: Record<TemplateSlot, FactKey>): string {
  const slots = Object.keys(bindings).sort(compareStr) as TemplateSlot[];
  if (slots.length === 0) return '';
  return `, binding ${slots.map((s) => `${s}→${bindings[s]}`).join(', ')}`;
}

/**
 * Facts are compared BY KEY (highest embedded revision per key), because that is the unit a
 * merchant reasons about: "what does the bot now say about returns.window?".
 */
function diffFacts(base: BrainManifest, candidate: BrainManifest): FactDiff[] {
  const beforeByKey = highestByKey(base.facts);
  const afterByKey = highestByKey(candidate.facts);
  const keys = [...new Set([...beforeByKey.keys(), ...afterByKey.keys()])].sort(compareStr);

  const out: FactDiff[] = [];
  for (const key of keys) {
    const before = beforeByKey.get(key) ?? null;
    const after = afterByKey.get(key) ?? null;
    if (before && after && before.valueHash === after.valueHash && before.revision === after.revision) {
      continue;
    }
    const valueBefore = before ? describeFactValue(before.value) : null;
    const valueAfter = after ? describeFactValue(after.value) : null;
    const provenanceBefore = before ? describeProvenance(before.provenance) : null;
    const provenanceAfter = after ? describeProvenance(after.provenance) : null;

    const change: ChangeKind = !before ? 'added' : !after ? 'removed' : 'changed';
    const summary =
      change === 'added'
        ? `Added fact '${key}' = ${valueAfter} (revision ${after?.revision}, ${provenanceAfter}).`
        : change === 'removed'
          ? `Removed fact '${key}' (was ${valueBefore}).`
          : `Changed fact '${key}': ${valueBefore} → ${valueAfter} ` +
            `(revision ${before?.revision} → ${after?.revision}, now ${provenanceAfter}).`;

    out.push({
      key: (after ?? before)!.key,
      change,
      before,
      after,
      valueBefore,
      valueAfter,
      provenanceBefore,
      provenanceAfter,
      summary,
    });
  }
  return out;
}

function highestByKey(snapshots: readonly FactSnapshot[]): Map<string, FactSnapshot> {
  const map = new Map<string, FactSnapshot>();
  for (const s of snapshots) {
    const current = map.get(String(s.key));
    if (!current || s.revision > current.revision) map.set(String(s.key), s);
  }
  return map;
}

function diffProducts(base: BrainManifest, candidate: BrainManifest): ProductDiff[] {
  const beforeById = new Map(base.products.map((p) => [String(p.id), p]));
  const afterById = new Map(candidate.products.map((p) => [String(p.id), p]));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort(compareStr);

  const out: ProductDiff[] = [];
  for (const id of ids) {
    const before = beforeById.get(id) ?? null;
    const after = afterById.get(id) ?? null;
    if (before && after && before.contentHash === after.contentHash) continue;
    const change: ChangeKind = !before ? 'added' : !after ? 'removed' : 'changed';
    const summary =
      change === 'added'
        ? `Added product ${after?.sku} “${after?.title}” at ${money(after!.priceCents, after!.currency)}, stock ${after?.stockQty}.`
        : change === 'removed'
          ? `Removed product ${before?.sku} “${before?.title}”.`
          : `Changed product ${after?.sku}: ${money(before!.priceCents, before!.currency)} → ` +
            `${money(after!.priceCents, after!.currency)}, stock ${before?.stockQty} → ${after?.stockQty} ` +
            `(revision ${before?.revision} → ${after?.revision}).`;
    out.push({ productId: (after ?? before)!.id, change, before, after, summary });
  }
  return out;
}

function compareStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
