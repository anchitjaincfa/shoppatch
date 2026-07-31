/**
 * The reviewable diff: what a merchant is actually approving.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { deterministicIdFactory, factId } from '@/core/ids';
import {
  compileCandidate,
  describeFactValue,
  describeProvenance,
  diffManifests,
  draftPatchFromCluster,
  provideFact,
  type PatchTarget,
} from '@/core/patches';
import type { ArticleTemplate, BrainManifest, FactSnapshot, Patch } from '@/core/types';
import {
  ACTOR,
  AT,
  BASE_VERSION_ID,
  BOT,
  CLUSTER,
  DOC_PROVENANCE,
  EMPTY_OVERLAY,
  GAPS,
  INTL_FEE_VALUE,
  INTL_REGIONS_VALUE,
  KEY_INTL_FEE,
  KEY_INTL_REGIONS,
  KEY_RETURNS_WINDOW,
  PRODUCTS,
  TEMPLATES,
  TPL_INTL,
  baseVersion,
  factTable,
  fixedClock,
} from './fixtures';

const TARGET: PatchTarget = {
  botId: BOT,
  baseVersionId: BASE_VERSION_ID,
  observedGeneration: 3,
  actor: ACTOR,
};
const TEMPLATE: ArticleTemplate = TEMPLATES.find((t) => t.id === TPL_INTL)!;

function readyPatch(): Patch {
  const drafted = draftPatchFromCluster(
    CLUSTER,
    GAPS,
    TEMPLATES,
    TARGET,
    fixedClock,
    deterministicIdFactory()
  );
  const a = provideFact(drafted, KEY_INTL_REGIONS, INTL_REGIONS_VALUE, DOC_PROVENANCE, TEMPLATE);
  if (!a.ok) throw new Error(a.message);
  const b = provideFact(a.value, KEY_INTL_FEE, INTL_FEE_VALUE, DOC_PROVENANCE, TEMPLATE);
  if (!b.ok) throw new Error(b.message);
  return b.value;
}

function candidateManifest(): BrainManifest {
  const compiled = compileCandidate({
    basePatch: readyPatch(),
    baseVersion: baseVersion(),
    facts: factTable(),
    products: PRODUCTS,
    ids: deterministicIdFactory(),
    clock: fixedClock,
    actor: ACTOR,
    overlay: EMPTY_OVERLAY,
    at: AT,
  });
  if (!compiled.ok) throw new Error(compiled.errors.join('; '));
  return compiled.version.manifest;
}

describe('diffManifests', () => {
  it('reports the added article, its template and its bindings', () => {
    const base = baseVersion().manifest;
    const diff = diffManifests(base, candidateManifest());

    expect(diff.hasChanges).toBe(true);
    expect(diff.articles).toHaveLength(1);
    const added = diff.articles[0];
    expect(added.change).toBe('added');
    expect(added.before).toBeNull();
    expect(added.templateAfter).toBe(TPL_INTL);
    expect(added.bindingChanges.map((b) => b.slot)).toEqual(['fee', 'regions']);
    expect(added.bindingChanges[0].summary).toBe(
      `slot 'fee' now bound to fact '${KEY_INTL_FEE}'`
    );
    expect(added.summary).toContain('Added article');
    expect(added.summary).toContain('tpl.shipping_international');
  });

  it('reports the newly embedded facts with value and provenance', () => {
    const base = baseVersion().manifest;
    const diff = diffManifests(base, candidateManifest());

    expect(diff.facts.map((f) => f.key)).toEqual([KEY_INTL_FEE, KEY_INTL_REGIONS]);
    const fee = diff.facts.find((f) => f.key === KEY_INTL_FEE)!;
    expect(fee.change).toBe('added');
    expect(fee.valueBefore).toBeNull();
    expect(fee.valueAfter).toBe('18.00 USD (free above 150.00 USD)');
    expect(fee.provenanceAfter).toContain('attested by act_merchant');
    expect(fee.summary).toContain(`Added fact '${KEY_INTL_FEE}' = 18.00 USD`);
    // returns.window is unchanged and must not appear.
    expect(diff.facts.some((f) => f.key === KEY_RETURNS_WINDOW)).toBe(false);
  });

  it('reports a CHANGED fact as old value → new value with provenance', () => {
    const base = baseVersion().manifest;
    const candidate = structuredClone(candidateManifest()) as BrainManifest;
    const changed: FactSnapshot = {
      factId: factId('fct_returns_window_v2'),
      key: KEY_RETURNS_WINDOW,
      revision: 2,
      value: { type: 'window', days: 60 },
      valueHash: canonicalHash({ type: 'window', days: 60 }),
      provenance: DOC_PROVENANCE,
    };
    candidate.facts = candidate.facts.map((f) => (f.key === KEY_RETURNS_WINDOW ? changed : f));

    const diff = diffManifests(base, candidate);
    const window = diff.facts.find((f) => f.key === KEY_RETURNS_WINDOW)!;
    expect(window.change).toBe('changed');
    expect(window.valueBefore).toBe('30 days');
    expect(window.valueAfter).toBe('60 days');
    expect(window.provenanceBefore).toContain('attested by');
    expect(window.provenanceAfter).toContain('approved document shipping-policy-2026.pdf');
    expect(window.summary).toBe(
      `Changed fact '${KEY_RETURNS_WINDOW}': 30 days → 60 days ` +
        `(revision 1 → 2, now approved document shipping-policy-2026.pdf (source src_policy_pdf)).`
    );
  });

  it('reports a removed article and a removed fact', () => {
    const base = baseVersion().manifest;
    const stripped: BrainManifest = { ...base, articles: [], facts: [] };
    const diff = diffManifests(base, stripped);
    expect(diff.articles[0].change).toBe('removed');
    expect(diff.articles[0].summary).toContain('Removed article “Returns window”');
    expect(diff.facts[0].change).toBe('removed');
    expect(diff.facts[0].summary).toContain(`Removed fact '${KEY_RETURNS_WINDOW}' (was 30 days)`);
  });

  it('reports product changes', () => {
    const base = baseVersion().manifest;
    const candidate = structuredClone(base) as BrainManifest;
    candidate.products = candidate.products.map((p) => ({
      ...p,
      priceCents: 13900,
      stockQty: 3,
      revision: 2,
      contentHash: canonicalHash({ sku: p.sku, revision: 2 }),
    }));
    const diff = diffManifests(base, candidate);
    expect(diff.products).toHaveLength(1);
    expect(diff.products[0].change).toBe('changed');
    expect(diff.products[0].summary).toBe(
      'Changed product TR-10: 129.00 USD → 139.00 USD, stock 12 → 3 (revision 1 → 2).'
    );
  });

  it('is empty for identical manifests', () => {
    const base = baseVersion().manifest;
    const diff = diffManifests(base, baseVersion().manifest);
    expect(diff.hasChanges).toBe(false);
    expect(diff.summary).toEqual([]);
  });

  it('renders every FactValue shape in plain language', () => {
    expect(describeFactValue({ type: 'countries', included: ['CA'], excluded: ['RU'] })).toBe(
      'ships to CA, excluding RU'
    );
    expect(describeFactValue({ type: 'window', days: 1 })).toBe('1 day');
    expect(describeFactValue({ type: 'fee', amountCents: 0, currency: 'USD' })).toBe('0.00 USD');
    expect(describeFactValue({ type: 'duration', minDays: 3, maxDays: 5 })).toBe('3–5 days');
    expect(describeFactValue({ type: 'boolean', value: false })).toBe('no');
    expect(describeFactValue({ type: 'text', value: 'store credit only' })).toBe(
      '“store credit only”'
    );
    expect(describeProvenance({ kind: 'unknown' })).toBe('unknown');
  });

  it('carries one plain-language summary line per change', () => {
    const diff = diffManifests(baseVersion().manifest, candidateManifest());
    expect(diff.summary).toHaveLength(
      diff.articles.length + diff.facts.length + diff.products.length
    );
    for (const line of diff.summary) expect(line.endsWith('.')).toBe(true);
  });
});
