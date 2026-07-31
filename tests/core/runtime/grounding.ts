/**
 * Shared structural checks used by every runtime test.
 *
 * This is the executable form of the safety claim: for EVERY segment the runtime emits, the
 * text must be reproducible from the pinned snapshot — approved copy verbatim, or a formatted
 * authorized FactValue, or a formatted pinned product field. If any code path ever slipped an
 * arbitrary string into a segment, this function would fail, in every scenario at once.
 */

import { expect } from 'vitest';
import { deriveActs, formatFactValue, formatProductField, selectSnapshot } from '@/core/runtime';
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

/** Every act must be re-derivable from the actions alone. */
export function assertActsDerived(frame: DecisionFrame): void {
  expect(frame.acts).toEqual(deriveActs(frame.actions));
}

/** The whole-frame check applied to every scenario in the suite. */
export function assertFrameSound(frame: DecisionFrame, manifest: BrainManifest): void {
  assertGrounded(frame, manifest);
  assertActsDerived(frame);
  expect(frame.engineMode).toBe('deterministic');
  // A non-answer always says so with an abstention action carrying an honest reason.
  if (frame.outcome === 'abstain') {
    expect(frame.actions.some((a) => a.kind === 'abstention')).toBe(true);
  }
}
