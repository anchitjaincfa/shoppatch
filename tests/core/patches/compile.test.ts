/**
 * The version compiler: self-contained or nothing.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { deterministicIdFactory, factId, iso } from '@/core/ids';
import {
  compileCandidate,
  draftPatchFromCluster,
  provideFact,
  type CompileInput,
  type PatchTarget,
} from '@/core/patches';
import { createFactResolver, resolveArticleFacts } from '@/core/runtime/facts';
import type { ArticleTemplate, BrainVersion, Patch, PolicyFact } from '@/core/types';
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

function input(overrides: Partial<CompileInput> = {}): CompileInput {
  return {
    basePatch: readyPatch(),
    baseVersion: baseVersion(),
    facts: factTable(),
    products: PRODUCTS,
    ids: deterministicIdFactory(),
    clock: fixedClock,
    actor: ACTOR,
    overlay: EMPTY_OVERLAY,
    at: AT,
    label: 'international shipping',
    ...overrides,
  };
}

function compileOk(overrides: Partial<CompileInput> = {}): BrainVersion {
  const result = compileCandidate(input(overrides));
  if (!result.ok) throw new Error(`expected compile to succeed: ${result.errors.join('; ')}`);
  return result.version;
}

describe('compileCandidate — success', () => {
  it('adds a template-bound article and pins the patch it came from', () => {
    const patch = readyPatch();
    const version = compileOk({ basePatch: patch });

    expect(version.parentVersionId).toBe(BASE_VERSION_ID);
    expect(version.compiledFromPatch).toEqual({ patchId: patch.id, patchRevision: patch.revision });
    expect(version.label).toBe('international shipping');
    expect(version.manifestHash).toBe(canonicalHash(version.manifest));

    const added = version.manifest.articles.find((a) => a.templateId === TPL_INTL)!;
    expect(added).toBeDefined();
    expect(added.factBindings).toEqual({
      fee: KEY_INTL_FEE,
      regions: KEY_INTL_REGIONS,
    });
    // A binding, never prose: the article has no renderable text field of its own.
    expect(Object.keys(added).sort()).toEqual(
      ['createdAt', 'factBindings', 'id', 'keywords', 'templateId', 'title', 'topic', 'workspaceId'].sort()
    );
    // Shopper-visible text still comes only from the code-owned copy registry.
    expect(version.manifest.copy).toEqual(baseVersion().manifest.copy);
  });

  it('produces a fully self-contained manifest: every required fact is embedded', () => {
    const version = compileOk();
    const manifest = version.manifest;

    // The pure runtime resolver must find every fact of every article, with no store access.
    const resolver = createFactResolver(manifest, EMPTY_OVERLAY);
    for (const article of manifest.articles) {
      const template = manifest.templates.find((t) => t.id === article.templateId)!;
      const resolutions = resolveArticleFacts(article, template, resolver);
      expect(resolutions.length).toBe(template.factSlots.length);
      for (const r of resolutions) {
        expect(r.failure).toBeNull();
        expect(r.resolved).not.toBeNull();
      }
    }
    expect(manifest.facts.map((f) => f.key).sort()).toEqual(
      [KEY_INTL_FEE, KEY_INTL_REGIONS, KEY_RETURNS_WINDOW].sort()
    );
    for (const snapshot of manifest.facts) {
      expect(snapshot.valueHash).toBe(canonicalHash(snapshot.value));
      expect(snapshot.provenance.kind).not.toBe('unknown');
    }
    expect(manifest.products.map((p) => p.id)).toEqual(PRODUCTS.map((p) => p.id));
  });

  it('is immutable and cannot reach the base version (aliasing)', () => {
    const base = baseVersion();
    const before = structuredClone(base);
    const version = compileOk({ baseVersion: base });

    expect(Object.isFrozen(version)).toBe(true);
    expect(Object.isFrozen(version.manifest.articles)).toBe(true);
    expect(Object.isFrozen(version.manifest.facts[0])).toBe(true);

    // No array or object is shared with the base.
    expect(version.manifest.articles).not.toBe(base.manifest.articles);
    expect(version.manifest.templates).not.toBe(base.manifest.templates);
    expect(version.manifest.articles[0]).not.toBe(base.manifest.articles[0]);
    expect(version.manifest.products[0]).not.toBe(base.manifest.products[0]);

    // Every mutation attempt throws (frozen) and, either way, the base is untouched.
    expect(() => {
      (version.manifest.articles as unknown as unknown[]).push({});
    }).toThrow();
    expect(() => {
      (version.manifest.articles[0] as { title: string }).title = 'tampered';
    }).toThrow();
    expect(() => {
      (version as { manifestHash: string }).manifestHash = 'tampered';
    }).toThrow();

    expect(base).toEqual(before);
    expect(base.manifest.articles).toHaveLength(1);
    expect(base.manifest.facts).toHaveLength(1);
  });

  it('is deterministic: identical inputs, identical manifestHash', () => {
    const a = compileOk();
    const b = compileOk();
    expect(b.manifestHash).toBe(a.manifestHash);
    expect(b.id).toBe(a.id);
  });

  it('changing a bound fact value changes the manifestHash', () => {
    const a = compileOk();
    const bumped: PolicyFact[] = factTable().map((f) =>
      f.key === KEY_INTL_FEE
        ? ({
            ...f,
            value: { type: 'fee', amountCents: 2500, currency: 'USD' },
            valueHash: canonicalHash({ type: 'fee', amountCents: 2500, currency: 'USD' }),
          } as PolicyFact)
        : f
    );
    const b = compileOk({ facts: bumped });
    expect(b.manifestHash).not.toBe(a.manifestHash);
  });

  it('picks the highest approved revision effective at the compile instant', () => {
    const table: PolicyFact[] = [
      ...factTable(),
      {
        ...factTable()[2],
        id: factId('fct_intl_fee_v2'),
        revision: 2,
        value: { type: 'fee', amountCents: 900, currency: 'USD' },
        valueHash: canonicalHash({ type: 'fee', amountCents: 900, currency: 'USD' }),
      } as PolicyFact,
    ];
    const version = compileOk({ facts: table });
    const fee = version.manifest.facts.find((f) => f.key === KEY_INTL_FEE)!;
    expect(fee.revision).toBe(2);
  });
});

describe('compileCandidate — refusals (never a partial version)', () => {
  it('refuses when a required fact is MISSING', () => {
    const result = compileCandidate(
      input({ facts: factTable().filter((f) => f.key !== KEY_INTL_FEE) })
    );
    expect(result.ok).toBe(false);
    expect(result.version).toBeNull();
    expect(result.errors.join(' ')).toContain(
      `required fact '${KEY_INTL_FEE}' (needed by art_`
    );
    expect(result.errors.join(' ')).toContain('has no approved revision effective at');
  });

  it('refuses when a required fact is REVOKED by the overlay', () => {
    const result = compileCandidate(
      input({
        overlay: { generation: 7, revokedFactIds: [factId('fct_intl_regions')], updatedAt: AT },
      })
    );
    expect(result.ok).toBe(false);
    expect(result.version).toBeNull();
    expect(result.errors.join(' ')).toContain('is revoked by overlay generation 7');
  });

  it('refuses when a required fact is HASH-MISMATCHED', () => {
    const tampered = factTable().map((f) =>
      f.key === KEY_INTL_REGIONS
        ? ({ ...f, value: { type: 'countries', included: ['CA', 'GB', 'RU'], excluded: [] } } as PolicyFact)
        : f
    );
    const result = compileCandidate(input({ facts: tampered }));
    expect(result.ok).toBe(false);
    expect(result.version).toBeNull();
    expect(result.errors.join(' ')).toContain('is hash-mismatched');
  });

  it('refuses when a fact is only draft/superseded, not approved', () => {
    const drafts = factTable().map((f) =>
      f.key === KEY_INTL_FEE ? ({ ...f, status: 'draft' } as PolicyFact) : f
    );
    const result = compileCandidate(input({ facts: drafts }));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('no approved revision');
  });

  it('refuses when the fact is not yet effective at the compile instant', () => {
    const future = factTable().map((f) =>
      f.key === KEY_INTL_FEE
        ? ({ ...f, effectiveFrom: iso('2099-01-01T00:00:00.000Z') } as PolicyFact)
        : f
    );
    const result = compileCandidate(input({ facts: future }));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('no approved revision effective at');
  });

  it('refuses a patch that still has unknown fact inputs', () => {
    const drafted = draftPatchFromCluster(
      CLUSTER,
      GAPS,
      TEMPLATES,
      TARGET,
      fixedClock,
      deterministicIdFactory()
    );
    const result = compileCandidate(input({ basePatch: drafted }));
    expect(result.ok).toBe(false);
    expect(result.version).toBeNull();
    expect(result.errors.join(' ')).toContain('unresolved fact input(s)');
  });

  it('refuses a value whose type the template slot does not accept', () => {
    const patch = readyPatch();
    const mangled: Patch = {
      ...patch,
      factInputs: patch.factInputs.map((i) =>
        i.key === KEY_INTL_FEE && i.status === 'provided'
          ? { ...i, value: { type: 'text' as const, value: 'about twenty dollars' } }
          : i
      ),
    };
    const result = compileCandidate(input({ basePatch: mangled }));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain("slot 'fee' accepts fee");
  });

  it('refuses a patch built against a different base version', () => {
    const patch = readyPatch();
    const other: BrainVersion = { ...baseVersion(), id: 'ver_other' as BrainVersion['id'] };
    const result = compileCandidate(input({ basePatch: patch, baseVersion: other }));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('is based on version ver_base, not ver_other');
  });

  it('refuses a template the base version has never reviewed', () => {
    const patch = readyPatch();
    const stripped = baseVersion();
    stripped.manifest.templates = stripped.manifest.templates.filter((t) => t.id !== TPL_INTL);
    stripped.manifestHash = canonicalHash(stripped.manifest);
    const result = compileCandidate(input({ basePatch: patch, baseVersion: stripped }));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('is not a reviewed template');
  });
});
