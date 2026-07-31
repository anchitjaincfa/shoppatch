/**
 * Shared structural checks used by every runtime test.
 *
 * These are the executable form of the safety claims, and they are deliberately harder than
 * "does the text come from the manifest". Two levels:
 *
 *   assertGrounded          — every segment's text is reproducible from the pinned snapshot.
 *   assertNoLaunderedClaims — no policy COMMITMENT sits in a copy segment without an adjacent
 *                             citation covering that specific topic.
 *
 * The second check is the one that earns its keep. An earlier version of this file treated
 * anything drawn from the manifest as inherently grounded, which meant it could not detect a
 * promise embedded in reviewed copy or a product title — precisely where an uncited claim
 * hides, since those render with provenance but no FactCitation.
 */

import { expect } from 'vitest';
import {
  deriveActs,
  findUngroundedClaims,
  formatFactValue,
  formatProductField,
  screenProductText,
  selectSnapshot,
} from '@/core/runtime';
import type { BrainManifest, DecisionFrame } from '@/core/types';

export function assertGrounded(frame: DecisionFrame, manifest: BrainManifest): void {
  // The concatenation invariant, checked on every single turn.
  expect(frame.renderedText).toBe(frame.segments.map((s) => s.text).join(''));

  for (const segment of frame.segments) {
    const source = segment.source;
    if (source.kind === 'copy') {
      const approved = manifest.copy.find((c) => c.id === source.copyId);
      expect(approved, `segment ${segment.id} cites unknown CopyId ${source.copyId}`).toBeDefined();
      expect(segment.text).toBe(approved!.text);
    } else if (source.kind === 'fact') {
      const { citation } = source;
      const snapshot = selectSnapshot(manifest, citation.key);
      expect(snapshot, `citation for unknown FactKey ${citation.key}`).not.toBeNull();
      expect(citation.factId).toBe(snapshot!.factId);
      expect(citation.revision).toBe(snapshot!.revision);
      expect(citation.valueHash).toBe(snapshot!.valueHash);
      expect(segment.text).toBe(formatFactValue(snapshot!.value));
    } else {
      const product = manifest.products.find((p) => p.id === source.productId);
      expect(product, 'segment cites unknown ProductId').toBeDefined();
      expect(source.revision).toBe(product!.revision);
      expect(segment.text).toBe(
        formatProductField(product!, source.field as 'title' | 'price' | 'stock' | 'sku')
      );
    }
  }
}

/**
 * No policy commitment reaches the shopper without evidence attached to that commitment.
 *
 * Applied to turns that ANSWER. Abstentions, clarifying questions and escalations are reviewed
 * copy that promises nothing, and holding "I don't have anything in stock that matches those
 * requirements" to a stock citation would be nonsense.
 */
export function assertNoLaunderedClaims(frame: DecisionFrame): void {
  if (frame.outcome !== 'respond') return;

  const ungrounded = findUngroundedClaims(frame.segments);
  expect(
    ungrounded.map((u) => `${u.segmentId}: uncited '${u.topic}' commitment "${u.term}"`)
  ).toEqual([]);

  // A product title or sku is merchant-controlled and renders with NO FactCitation, so it may
  // never carry a commitment at all.
  for (const segment of frame.segments) {
    if (segment.source.kind !== 'product') continue;
    expect(
      screenProductText(segment.text),
      `product segment ${segment.id} makes a commitment it cannot cite`
    ).toBeNull();
  }
}

/** Every act must be re-derivable from the actions alone. */
export function assertActsDerived(frame: DecisionFrame): void {
  expect(frame.acts).toEqual(deriveActs(frame.actions));
}

/** The whole-frame check applied to every scenario in the suite. */
export function assertFrameSound(frame: DecisionFrame, manifest: BrainManifest): void {
  assertGrounded(frame, manifest);
  assertNoLaunderedClaims(frame);
  assertActsDerived(frame);
  expect(frame.engineMode).toBe('deterministic');
  // A non-answer always says so with an abstention action carrying an honest reason.
  if (frame.outcome === 'abstain') {
    expect(frame.actions.some((a) => a.kind === 'abstention')).toBe(true);
  }
}
