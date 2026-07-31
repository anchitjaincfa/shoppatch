/**
 * The runtime's tolerances for how a real compiled manifest describes things — each one a
 * deterministic, documented rule rather than a fuzzy match:
 *   - closed vocabularies recognized through a simple plural fold;
 *   - catalog attributes given either per-variant or as a delimited set;
 *   - intent names that share one incidental word with a message;
 *   - copy located by role, with an explicit override always winning.
 */

import { describe, expect, it } from 'vitest';
import { copyId, templateId, templateSlot } from '@/core/ids';
import { RuntimeManifestError, runTurn } from '@/core/runtime';
import type { ApprovedCopy, ArticleTemplate, ProductSnapshot } from '@/core/types';
import {
  COPY,
  PLAYBOOK,
  PRODUCTS,
  PRODUCT_IDS,
  SLOT_NAMES,
  initialState,
  makeInput,
  makeManifest,
  reviseProduct,
} from './fixtures';
import { assertFrameSound } from './grounding';

describe('vocabulary tolerances', () => {
  it('recognizes a declared value through a simple plural fold', () => {
    const manifest = makeManifest();
    const first = runTurn(makeInput('I am looking for running shoes', { manifest }));
    const second = runTurn(
      makeInput('mostly on trails', { manifest, stateBefore: first.stateAfter })
    );
    // The canonical value stored is the merchant's declared one, not the shopper's plural.
    expect(second.frame.slotsAfter[SLOT_NAMES.surface]).toBe('trail');
  });

  it('matches an attribute given as a delimited set of values', () => {
    // A single catalog row covering many sizes, the common real-world shape.
    const multiSize: ProductSnapshot[] = PRODUCTS.map((p) =>
      reviseProduct(p, {
        attributes: { surface: p.attributes.surface, color: p.attributes.color, sizes: '9|10|11' },
      })
    );
    const manifest = makeManifest({ products: multiSize });
    const { frame } = runTurn(makeInput('black trail shoes in size 11', { manifest }));
    assertFrameSound(frame, manifest);
    expect(frame.outcome).toBe('respond');
    expect(frame.productCandidates.find((c) => c.role !== 'considered')).toBeDefined();
  });

  it('reports a delimited-set mismatch honestly in the trace', () => {
    const narrow: ProductSnapshot[] = PRODUCTS.map((p) =>
      reviseProduct(p, {
        attributes: { surface: p.attributes.surface, color: p.attributes.color, sizes: '9|10' },
      })
    );
    const manifest = makeManifest({ products: narrow });
    const { frame } = runTurn(makeInput('black trail shoes in size 11', { manifest }));
    expect(frame.productCandidates.every((c) => c.rejectedBecause !== null)).toBe(true);
    expect(frame.productCandidates[0].rejectedBecause).toBe("size does not include '11'");
  });

  it('does not open a sales flow on one incidental word of an intent name', () => {
    const manifest = makeManifest({
      playbooks: [{ ...PLAYBOOK, triggerIntents: ['what_should_i_buy', 'compare_products'] }],
    });
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    // 'what' is one token of four; the playbook stays closed and the policy question is answered.
    expect(frame.playbookId).toBeNull();
    expect(frame.outcome).toBe('respond');
    expect(frame.reasonCode).toBe('answered_from_article');
  });

  it('opens the flow when a majority of the intent name is present', () => {
    const manifest = makeManifest({
      playbooks: [{ ...PLAYBOOK, triggerIntents: ['returns_policy'] }],
    });
    const { frame } = runTurn(makeInput('what is your returns policy', { manifest }));
    expect(frame.playbookId).toBe(PLAYBOOK.id);
    expect(frame.outcome).toBe('clarify');
  });
});

describe('copy resolution', () => {
  it('finds fallback copy under an alternative naming convention', () => {
    const renamed: ApprovedCopy[] = COPY.map((c) => ({
      ...c,
      id: String(c.id).startsWith('copy.fallback.')
        ? copyId(String(c.id).replace('copy.fallback.below_threshold', 'cp.abstain.general'))
        : c.id,
    })).filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i);
    const manifest = makeManifest({ copy: renamed });
    const { frame } = runTurn(makeInput('qqqq zzzz', { manifest }));
    assertFrameSound(frame, manifest);
    expect(frame.outcome).toBe('abstain');
    expect(frame.segments[0].source).toEqual({ kind: 'copy', copyId: copyId('cp.abstain.general') });
  });

  it('prefers an explicit override over every convention', () => {
    const manifest = makeManifest();
    const { frame } = runTurn(makeInput('qqqq zzzz', { manifest }), {
      copy: { 'fallback.below_threshold': copyId('copy.fallback.generic') },
    });
    expect(frame.segments[0].source).toEqual({
      kind: 'copy',
      copyId: copyId('copy.fallback.generic'),
    });
  });

  it('emits nothing rather than invent an apology when no fallback copy exists at all', () => {
    // A manifest with no approved way to say "I don't know" is unusable, but the caller still
    // gets a complete, honest frame: abstain, zero segments, empty text. Never an exception in
    // a chat loop, and never a sentence this runtime made up.
    const manifest = makeManifest({
      copy: COPY.filter((c) => !/fallback|abstain/.test(String(c.id))),
    });
    const { frame } = runTurn(makeInput('qqqq zzzz', { manifest }));
    expect(frame.outcome).toBe('abstain');
    expect(frame.segments).toEqual([]);
    expect(frame.renderedText).toBe('');
    expect(frame.actions).toEqual([{ kind: 'abstention', reason: 'below_threshold' }]);
  });
});

describe('reviewed product templates', () => {
  const requested = templateSlot('requested');
  const alternative = templateSlot('alternative');

  const extraCopy: ApprovedCopy[] = [
    { id: copyId('copy.oos.intro'), text: 'The ' },
    { id: copyId('copy.oos.unavailable'), text: ' is sold out. ' },
    { id: copyId('copy.oos.alt'), text: 'In stock instead: ' },
    { id: copyId('copy.oos.end'), text: '.' },
  ];

  const oosTemplate: ArticleTemplate = {
    id: templateId('tpl.oos'),
    name: 'Out of stock alternative',
    topic: 'out_of_stock',
    nodes: [
      { kind: 'copy', copyId: copyId('copy.oos.intro') },
      { kind: 'product', slot: requested, field: 'title' },
      { kind: 'copy', copyId: copyId('copy.oos.unavailable') },
      { kind: 'copy', copyId: copyId('copy.oos.alt') },
      { kind: 'product', slot: alternative, field: 'sku' },
      { kind: 'copy', copyId: copyId('copy.oos.end') },
    ],
    factSlots: [],
    productSlots: [requested, alternative],
  };

  it('binds the requested and the offered product to their own slots', () => {
    const manifest = makeManifest({
      copy: [...COPY, ...extraCopy],
      templates: [...makeManifest().templates, oosTemplate],
    });
    const { frame } = runTurn(
      makeInput('do you have the black trail shoe in size 11', {
        manifest,
        stateBefore: initialState(),
      }),
      { substitution: { varyAttributes: ['color'] } }
    );
    assertFrameSound(frame, manifest);
    expect(frame.reasonCode).toBe('out_of_stock_offered_alternative');

    const productSources = frame.segments.flatMap((s) =>
      s.source.kind === 'product' ? [s.source] : []
    );
    expect(productSources).toHaveLength(2);
    // First the thing the shopper asked for, then the substitute — never the same product twice.
    expect(productSources[0].productId).toBe(PRODUCT_IDS.trail11Black);
    expect(productSources[1].productId).toBe(PRODUCT_IDS.trail11Blue);
    expect(frame.renderedText).toBe(
      'The Summit Trail Runner is sold out. In stock instead: SUM-TR-11-BLU.'
    );
  });
});
