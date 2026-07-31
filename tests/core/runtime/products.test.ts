/**
 * Product matching, and the one place the bot is allowed to answer with something other than
 * what was asked for: an out-of-stock exact match may be answered with an in-stock ALTERNATIVE,
 * but only one that still satisfies every declared constraint.
 */

import { describe, expect, it } from 'vitest';
import { runTurn } from '@/core/runtime';
import type { ProductSnapshot } from '@/core/types';
import {
  PRODUCTS,
  PRODUCT_IDS,
  SLOT_NAMES,
  makeInput,
  makeManifest,
} from './fixtures';
import { assertFrameSound } from './grounding';

const manifest = makeManifest();
const OOS_QUESTION = 'do you have the black trail shoe in size 11';

function productById(id: ProductSnapshot['id']): ProductSnapshot {
  return PRODUCTS.find((p) => p.id === id)!;
}

describe('product decisions', () => {
  it('offers an in-stock alternative that satisfies the stated constraints', () => {
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }));
    assertFrameSound(frame, manifest);

    // The shopper's exact request is out of stock.
    expect(productById(PRODUCT_IDS.trail11Black).stockQty).toBe(0);
    expect(frame.slotsAfter[SLOT_NAMES.size]).toBe('11');
    expect(frame.slotsAfter[SLOT_NAMES.surface]).toBe('trail');
    expect(frame.slotsAfter[SLOT_NAMES.color]).toBe('black');

    expect(frame.outcome).toBe('respond');
    expect(frame.reasonCode).toBe('out_of_stock_offered_alternative');

    const action = frame.actions[0];
    expect(action.kind).toBe('alternative');
    if (action.kind !== 'alternative') throw new Error('unreachable');

    const offered = productById(action.productId);
    // Declared constraints (size, surface) hold. Only the undeclared preference changed.
    expect(offered.attributes.size).toBe('11');
    expect(offered.attributes.surface).toBe('trail');
    expect(offered.stockQty).toBeGreaterThan(0);
    expect(action.stockQtyAtDecision).toBe(offered.stockQty);
    expect(action.productRevision).toBe(offered.revision);
    expect(frame.acts).toEqual(['offered_alternative']);
  });

  it('never substitutes across a declared constraint', () => {
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }));
    const action = frame.actions[0];
    if (action.kind !== 'alternative') throw new Error('unreachable');
    // The road shoe is in stock in size 11 and black — and is still not offered, because
    // 'surface' is a declared constraint.
    expect(action.productId).not.toBe(PRODUCT_IDS.road11Black);
    expect(action.productId).toBe(PRODUCT_IDS.trail11Blue);
  });

  it('explains every rejected product in the trace', () => {
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }));
    expect(frame.productCandidates).toHaveLength(PRODUCTS.length);

    const byId = new Map(frame.productCandidates.map((c) => [c.productId, c]));
    expect(byId.get(PRODUCT_IDS.trail11Blue)?.role).toBe('alternative');
    expect(byId.get(PRODUCT_IDS.trail11Blue)?.rejectedBecause).toBeNull();
    expect(byId.get(PRODUCT_IDS.trail11Black)?.rejectedBecause).toBe('out of stock');
    expect(byId.get(PRODUCT_IDS.road11Black)?.rejectedBecause).toBe("surface is 'road', not 'trail'");
    expect(byId.get(PRODUCT_IDS.trail10Black)?.rejectedBecause).toBe("size is '10', not '11'");
    // Stock is recorded at decision time for every candidate, not just the chosen one.
    for (const candidate of frame.productCandidates) {
      expect(candidate.stockQtyAtDecision).toBe(productById(candidate.productId).stockQty);
    }
  });

  it('abstains when nothing in stock satisfies the declared constraints', () => {
    // Everything that fits size 11 on trail is gone.
    const soldOut = makeManifest({
      products: PRODUCTS.map((p) =>
        p.attributes.size === '11' && p.attributes.surface === 'trail' ? { ...p, stockQty: 0 } : p
      ),
    });
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest: soldOut }));
    assertFrameSound(frame, soldOut);

    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('out_of_stock_no_alternative');
    expect(frame.actions).toEqual([
      { kind: 'abstention', reason: 'out_of_stock_no_alternative' },
    ]);
    expect(frame.acts).toEqual(['abstained']);
    expect(frame.renderedText).toBe(
      "I don't have anything in stock that matches those requirements."
    );
  });

  it('recommends the exact match when it is in stock', () => {
    const { frame } = runTurn(makeInput('trail shoes in size 10 please', { manifest }));
    expect(frame.outcome).toBe('respond');
    expect(frame.reasonCode).toBe('answered_from_product');
    expect(frame.actions[0]).toEqual({
      kind: 'recommendation',
      productId: PRODUCT_IDS.trail10Black,
      productRevision: 2,
    });
    expect(frame.acts).toEqual(['recommended_product']);
    // Product claims are rendered from pinned snapshot fields, with the revision cited.
    const productSegments = frame.segments.filter((s) => s.source.kind === 'product');
    expect(productSegments.length).toBeGreaterThan(0);
    expect(frame.renderedText).toContain('$140.00');
  });

  it('ranks the catalog independently of the order products are listed', () => {
    const reversed = makeManifest({ products: [...PRODUCTS].reverse() });
    const a = runTurn(makeInput(OOS_QUESTION, { manifest }));
    const b = runTurn(makeInput(OOS_QUESTION, { manifest: reversed }));
    expect(b.frame.productCandidates).toEqual(a.frame.productCandidates);
    expect(b.frame.renderedText).toBe(a.frame.renderedText);
  });
});
