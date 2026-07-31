/**
 * The runtime has exactly one failure mode that is not a shopper-facing abstention:
 * the manifest itself is structurally unusable (a copy node points at a CopyId that is not in
 * the approved copy registry, an article names a template that does not exist, a template has
 * a product slot nobody bound).
 *
 * These are compile-time defects of the BrainVersion, not conversational situations, and there
 * is deliberately no GapReasonCode for them: inventing a shopper-facing message here would be
 * exactly the "assert instead of execute" failure the product exists to prevent. The compiler
 * / seed validator is responsible for making them unreachable; the runtime refuses loudly.
 */
export class RuntimeManifestError extends Error {
  constructor(message: string) {
    super(`[shoppatch/manifest] ${message}`);
    this.name = 'RuntimeManifestError';
  }
}
