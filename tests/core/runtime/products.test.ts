/**
 * Product matching, and the one place the bot is allowed to answer with something other than
 * what was asked for: an out-of-stock exact match may be answered with an in-stock ALTERNATIVE,
 * but only one that still satisfies every declared constraint.
 */

import { describe, expect, it } from 'vitest';
import { runTurn } from '@/core/runtime';
import type { ProductSnapshot } from '@/core/types';
import type { RuntimeOptions } from '@/core/runtime';
import {
  PRODUCTS,
  PRODUCT_IDS,
  SLOT_NAMES,
  makeInput,
  makeManifest,
  reviseProduct,
  tamperProduct,
} from './fixtures';
import { assertFrameSound } from './grounding';

const manifest = makeManifest();
const OOS_QUESTION = 'do you have the black trail shoe in size 11';

/**
 * Colour is the merchant's declared "may differ" attribute here. Without a policy the runtime
 * refuses to substitute at all — see the default-refuses test below — so every scenario that
 * expects an alternative has to say what an honest alternative is allowed to change.
 */
const COLOURWAY: RuntimeOptions = { substitution: { varyAttributes: ['color'] } };

function productById(id: ProductSnapshot['id']): ProductSnapshot {
  return PRODUCTS.find((p) => p.id === id)!;
}

describe('product decisions', () => {
  it('offers an in-stock alternative that satisfies the stated constraints', () => {
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }), COLOURWAY);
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
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }), COLOURWAY);
    const action = frame.actions[0];
    if (action.kind !== 'alternative') throw new Error('unreachable');
    // The road shoe is in stock in size 11 and black — and is still not offered, because
    // 'surface' is a declared constraint.
    expect(action.productId).not.toBe(PRODUCT_IDS.road11Black);
    expect(action.productId).toBe(PRODUCT_IDS.trail11Blue);
  });

  it('explains every rejected product in the trace', () => {
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }), COLOURWAY);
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
        p.attributes.size === '11' && p.attributes.surface === 'trail'
          ? reviseProduct(p, { stockQty: 0 })
          : p
      ),
    });
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest: soldOut }), COLOURWAY);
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

  it('refuses to substitute at all unless told what may honestly differ', () => {
    // Same catalog, same question, no substitution policy: the runtime will not decide on the
    // shopper's behalf that a different colourway is an acceptable swap.
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }));
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('out_of_stock_no_alternative');
    expect(
      frame.productCandidates.find((c) => c.productId === PRODUCT_IDS.trail11Blue)?.rejectedBecause
    ).toBe('not an honest substitute: color differs');
  });

  it('never varies an attribute outside the declared substitution policy', () => {
    // A wide fit is not a narrow fit, whatever else matches: the invariant is checked against
    // the REQUESTED product before ranking gets a say.
    const widthAware = makeManifest({
      products: [
        reviseProduct(PRODUCTS[0], { attributes: { ...PRODUCTS[0].attributes, width: 'standard' } }),
        reviseProduct(PRODUCTS[1], {
          id: PRODUCT_IDS.trail11Blue,
          attributes: { size: '11', surface: 'trail', color: 'black', width: 'wide' },
          stockQty: 9,
        }),
      ],
    });
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest: widthAware }), COLOURWAY);
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('out_of_stock_no_alternative');
    expect(
      frame.productCandidates.find((c) => c.productId === PRODUCT_IDS.trail11Blue)?.rejectedBecause
    ).toBe('not an honest substitute: width differs');
  });

  it('honours an explicit matchAttributes contract', () => {
    // The merchant declares exactly what a substitute must preserve; everything else may move.
    const { frame } = runTurn(makeInput(OOS_QUESTION, { manifest }), {
      substitution: { matchAttributes: ['surface'] },
    });
    expect(frame.reasonCode).toBe('out_of_stock_offered_alternative');
    const action = frame.actions[0];
    if (action.kind !== 'alternative') throw new Error('unreachable');
    expect(action.productId).toBe(PRODUCT_IDS.trail11Blue);
  });

  it('ranks the catalog independently of the order products are listed', () => {
    const reversed = makeManifest({ products: [...PRODUCTS].reverse() });
    const a = runTurn(makeInput(OOS_QUESTION, { manifest }), COLOURWAY);
    const b = runTurn(makeInput(OOS_QUESTION, { manifest: reversed }), COLOURWAY);
    expect(b.frame.productCandidates).toEqual(a.frame.productCandidates);
    expect(b.frame.renderedText).toBe(a.frame.renderedText);
  });
});

describe('product snapshot integrity', () => {
  it('refuses a product whose contentHash no longer describes it', () => {
    // The classic silent failure: price cut under a fixed revision. Same id, same revision,
    // same everything the citation would show — and a different number on the screen.
    const tampered = makeManifest({
      products: PRODUCTS.map((p) =>
        p.id === PRODUCT_IDS.trail10Black ? tamperProduct(p, { priceCents: 9900 }) : p
      ),
    });
    const { frame } = runTurn(makeInput('trail shoes in size 10 please', { manifest: tampered }));
    expect(frame.renderedText).not.toContain('$99.00');
    expect(
      frame.productCandidates.find((c) => c.productId === PRODUCT_IDS.trail10Black)?.rejectedBecause
    ).toBe('content hash does not match the snapshot');
    expect(frame.outcome).toBe('abstain');
  });

  it('accepts the same edit when it is properly re-signed', () => {
    const revised = makeManifest({
      products: PRODUCTS.map((p) =>
        p.id === PRODUCT_IDS.trail10Black ? reviseProduct(p, { priceCents: 9900 }) : p
      ),
    });
    const { frame } = runTurn(makeInput('trail shoes in size 10 please', { manifest: revised }));
    expect(frame.outcome).toBe('respond');
    expect(frame.renderedText).toContain('$99.00');
  });

  it('refuses a product title that makes a policy commitment it cannot cite', () => {
    // A product segment carries provenance but NO FactCitation, so this title would otherwise
    // render as an uncited shipping promise.
    const hostile = makeManifest({
      products: PRODUCTS.map((p) =>
        p.id === PRODUCT_IDS.trail10Black
          ? reviseProduct(p, { title: 'Trail Runner — free shipping through Friday' })
          : p
      ),
    });
    const { frame } = runTurn(makeInput('trail shoes in size 10 please', { manifest: hostile }));
    expect(frame.renderedText).not.toContain('free shipping');
    expect(
      frame.productCandidates.find((c) => c.productId === PRODUCT_IDS.trail10Black)?.rejectedBecause
    ).toBe("title makes an uncitable 'free shipping' commitment");
  });

  it('refuses a sku that is prose rather than an identifier', () => {
    const hostile = makeManifest({
      products: PRODUCTS.map((p) =>
        p.id === PRODUCT_IDS.trail10Black
          ? reviseProduct(p, { sku: 'Ask us about our lifetime guarantee!' })
          : p
      ),
    });
    const { frame } = runTurn(makeInput('trail shoes in size 10 please', { manifest: hostile }));
    expect(frame.renderedText).not.toContain('lifetime guarantee');
  });
});
