/**
 * THE VERSION COMPILER.
 *
 * Takes a patch whose facts the merchant has supplied and produces a candidate
 * BrainVersion: the base manifest, plus one new KbArticle that BINDS a reviewed template to
 * fact keys, with every fact and product the manifest needs RESOLVED AND EMBEDDED as an
 * immutable snapshot.
 *
 * Three properties this file is responsible for:
 *
 * 1. NO FREE PROSE. The added article is a template binding. There is no field on
 *    KbArticle a merchant could type shopper-visible text into, and this compiler never
 *    invents copy: shopper-visible text comes only from `manifest.copy`, which is
 *    code-owned and carried over from the base verbatim.
 *
 * 2. SELF-CONTAINED. Every fact key required by every article in the resulting manifest is
 *    resolved to a FactSnapshot and embedded, and products are embedded as ProductSnapshots.
 *    That is what makes `runTurn` a pure function of (manifest, overlay, state, message) and
 *    an eval run exactly reproducible.
 *
 * 3. FAIL CLOSED. If ANY required fact is unresolvable, revoked or hash-mismatched, the
 *    compile REFUSES and returns errors. It never emits a partial version — a manifest that
 *    is missing a fact is a bot that abstains in production, discovered late.
 *
 * The returned version is deep-frozen and built entirely from fresh clones, so it cannot
 * alias — let alone mutate — the base version's arrays.
 */

import { canonicalHash } from '@/core/hash';
import type { IdFactory } from '@/core/ids';
import { articleId as makeArticleId, iso, versionId as makeVersionId } from '@/core/ids';
import type {
  Actor,
  ArticleTemplate,
  BrainManifest,
  BrainVersion,
  FactKey,
  FactSnapshot,
  Iso8601,
  KbArticle,
  Patch,
  PolicyFact,
  ProductSnapshot,
  RevocationOverlay,
  TemplateSlot,
} from '@/core/types';

// ═══════════════════════════ fact resolution (mirrors the FROZEN rule) ═══════════════════════════

/**
 * The frozen resolution rule, restated: among facts with the same key and status
 * 'approved', select those whose [effectiveFrom, effectiveTo) contains `at` — effectiveFrom
 * INCLUSIVE, effectiveTo EXCLUSIVE, null effectiveTo open-ended; highest revision wins.
 *
 * The authoritative implementation is `resolveApprovedFactFrom` in src/store/semantics.ts.
 * core/ deliberately does not import store/ (that would invert the layering), so
 * tests/core/patches/compile.test.ts asserts the two agree on a shared fixture table.
 */
export function resolveApprovedFactAt(
  facts: readonly PolicyFact[],
  key: FactKey,
  at: Iso8601
): PolicyFact | null {
  const t = Date.parse(at);
  let best: PolicyFact | null = null;
  for (const f of facts) {
    if (f.key !== key) continue;
    if (f.status !== 'approved') continue;
    const from = Date.parse(f.effectiveFrom);
    if (!(from <= t)) continue;
    if (f.effectiveTo !== null && !(t < Date.parse(f.effectiveTo))) continue;
    if (best === null || f.revision > best.revision) best = f;
  }
  return best;
}

// ═══════════════════════════ input / output ═══════════════════════════

export interface CompileInput {
  /** The patch to compile. Must have no 'unknown' fact inputs. */
  basePatch: Patch;
  /** The version the patch was written against — the new version's parent. */
  baseVersion: BrainVersion;
  /**
   * The workspace's FULL fact table. Every article in the resulting manifest — including
   * the ones inherited from the base — is re-resolved against it, so a caller that passes
   * only the new facts gets a refusal rather than a silently degraded manifest.
   */
  facts: readonly PolicyFact[];
  /** The catalog to embed. Merged over the base manifest's products by product id. */
  products: readonly ProductSnapshot[];
  ids: IdFactory;
  clock: () => number;
  actor: Actor;
  /** Live safety overlay. A revoked fact refuses the compile rather than shipping it. */
  overlay?: RevocationOverlay;
  /** Resolution instant for the frozen fact rule. Defaults to `clock()`. */
  at?: Iso8601;
  label?: string;
  note?: string;
}

export type CompileResult =
  | { ok: true; version: BrainVersion; errors: string[] }
  | { ok: false; version: null; errors: string[] };

// ═══════════════════════════ the compiler ═══════════════════════════

export function compileCandidate(input: CompileInput): CompileResult {
  const errors: string[] = [];
  const { basePatch: patch, baseVersion } = input;
  const at = input.at ?? iso(new Date(input.clock()).toISOString());
  const overlay = input.overlay ?? { generation: 0, revokedFactIds: [], updatedAt: at };
  const revoked = new Set<string>(overlay.revokedFactIds);

  // ── 0. the patch must belong where it claims to ──
  if (patch.baseVersionId !== baseVersion.id) {
    errors.push(
      `patch ${patch.id} is based on version ${patch.baseVersionId}, not ${baseVersion.id}`
    );
  }
  if (patch.workspaceId !== baseVersion.workspaceId || patch.botId !== baseVersion.botId) {
    errors.push(
      `patch ${patch.id} (workspace ${patch.workspaceId} / bot ${patch.botId}) does not ` +
        `belong to base version's workspace ${baseVersion.workspaceId} / bot ${baseVersion.botId}`
    );
  }

  // ── 1. every required fact input must have been provided ──
  const unknown = patch.factInputs.filter((i) => i.status === 'unknown').map((i) => i.key);
  if (unknown.length > 0) {
    errors.push(
      `patch ${patch.id} has ${unknown.length} unresolved fact input(s): ${unknown.join(', ')} ` +
        `— provide them or leave the patch awaiting facts (the bot keeps abstaining)`
    );
  }

  // ── 2. the template must be one of the base manifest's reviewed templates ──
  const template = baseVersion.manifest.templates.find(
    (t) => t.id === patch.proposedArticle.templateId
  );
  if (!template) {
    errors.push(
      `template ${patch.proposedArticle.templateId} is not a reviewed template of version ${baseVersion.id}`
    );
  }

  // ── 3. the binding must type-check against the template's declared slots ──
  if (template) {
    errors.push(...checkBindingTypes(patch, template));
  }

  // Structural problems make fact resolution meaningless — refuse now.
  if (errors.length > 0) return { ok: false, version: null, errors };

  // ── 4. build the new article (a BINDING, never prose) ──
  const newArticle: KbArticle = {
    id: makeArticleId(input.ids.next('art')),
    workspaceId: patch.workspaceId,
    title: patch.proposedArticle.title,
    topic: patch.proposedArticle.topic,
    keywords: [...patch.proposedArticle.keywords],
    templateId: patch.proposedArticle.templateId,
    factBindings: { ...patch.proposedArticle.factBindings },
    createdAt: at,
  };

  // Fresh clones throughout: the candidate must never alias the base's arrays or objects.
  const base = structuredClone(baseVersion.manifest) as BrainManifest;
  const articles: KbArticle[] = [...base.articles, newArticle];

  // ── 5. resolve EVERY fact every article requires ──
  const templatesById = new Map<string, ArticleTemplate>(base.templates.map((t) => [t.id, t]));
  const required = new Map<FactKey, string[]>(); // key -> which articles need it
  for (const article of articles) {
    const tpl = templatesById.get(article.templateId);
    if (!tpl) {
      errors.push(`article ${article.id} references unknown template ${article.templateId}`);
      continue;
    }
    for (const { slot } of tpl.factSlots) {
      const key = article.factBindings[slot as TemplateSlot];
      if (!key) {
        errors.push(`article ${article.id} leaves template slot '${slot}' unbound`);
        continue;
      }
      const who = required.get(key);
      if (who) who.push(String(article.id));
      else required.set(key, [String(article.id)]);
    }
  }

  const snapshots: FactSnapshot[] = [];
  for (const key of [...required.keys()].sort(compareStr)) {
    const users = required.get(key) ?? [];
    const row = resolveApprovedFactAt(input.facts, key, at);
    if (!row) {
      errors.push(
        `required fact '${key}' (needed by ${users.join(', ')}) has no approved revision effective at ${at}`
      );
      continue;
    }
    if (row.status !== 'approved') {
      // Unreachable via resolveApprovedFactAt; kept so the narrowing below is honest.
      errors.push(`required fact '${key}' resolved to a ${row.status} revision`);
      continue;
    }
    if (revoked.has(String(row.id))) {
      errors.push(
        `required fact '${key}' (revision ${row.revision}) is revoked by overlay generation ${overlay.generation}`
      );
      continue;
    }
    const recomputed = canonicalHash(row.value);
    if (row.valueHash !== recomputed) {
      errors.push(
        `required fact '${key}' (revision ${row.revision}) is hash-mismatched: stored ${row.valueHash}, recomputed ${recomputed}`
      );
      continue;
    }
    snapshots.push({
      factId: row.id,
      key: row.key,
      revision: row.revision,
      value: structuredClone(row.value),
      valueHash: row.valueHash,
      provenance: structuredClone(row.provenance),
    });
  }

  // ── 6. products ──
  const products = mergeProducts(base.products, input.products, errors);

  // A partial version is never emitted.
  if (errors.length > 0) return { ok: false, version: null, errors };

  const manifest: BrainManifest = {
    templates: base.templates,
    copy: base.copy,
    articles,
    facts: snapshots,
    products,
    playbooks: base.playbooks,
    guardrails: base.guardrails,
    retrieval: base.retrieval,
    engine: base.engine,
  };

  const version: BrainVersion = {
    id: makeVersionId(input.ids.next('ver')),
    workspaceId: baseVersion.workspaceId,
    botId: baseVersion.botId,
    parentVersionId: baseVersion.id,
    label: input.label ?? defaultLabel(patch),
    manifest,
    manifestHash: canonicalHash(manifest),
    compiledFromPatch: { patchId: patch.id, patchRevision: patch.revision },
    note: input.note ?? '',
    createdAt: at,
    createdBy: input.actor.id,
  };

  return { ok: true, version: deepFreeze(version), errors: [] };
}

function defaultLabel(patch: Patch): string {
  return `${patch.proposedArticle.topic} · patch ${patch.id} r${patch.revision}`;
}

/**
 * Binding a `fee` into a slot that accepts only `window` must fail at PATCH COMPILE TIME,
 * not at render time in front of a shopper. The value's type is read from the patch's own
 * provided input, so a slot whose key is still unknown simply has nothing to check yet
 * (step 1 has already refused that case).
 */
function checkBindingTypes(patch: Patch, template: ArticleTemplate): string[] {
  const errors: string[] = [];
  const bindings = patch.proposedArticle.factBindings;
  for (const { slot, accepts } of template.factSlots) {
    const key = bindings[slot];
    if (!key) {
      errors.push(`patch ${patch.id} leaves template slot '${slot}' unbound`);
      continue;
    }
    const input = patch.factInputs.find((i) => i.key === key);
    if (!input) {
      errors.push(`patch ${patch.id} binds slot '${slot}' to '${key}' but declares no input for it`);
      continue;
    }
    if (input.status === 'provided' && !accepts.includes(input.value.type)) {
      errors.push(
        `slot '${slot}' accepts ${accepts.join(' | ')}, but bound fact '${key}' is a '${input.value.type}'`
      );
    }
  }
  for (const boundSlot of Object.keys(bindings) as TemplateSlot[]) {
    if (!template.factSlots.some((s) => s.slot === boundSlot)) {
      errors.push(
        `patch ${patch.id} binds slot '${boundSlot}', which template ${template.id} does not declare`
      );
    }
  }
  return errors;
}

/**
 * Base catalog, overridden by same-id entries from the caller, sorted by id so the manifest
 * hash does not depend on input order.
 */
function mergeProducts(
  baseProducts: readonly ProductSnapshot[],
  incoming: readonly ProductSnapshot[],
  errors: string[]
): ProductSnapshot[] {
  const byId = new Map<string, ProductSnapshot>();
  for (const p of baseProducts) byId.set(String(p.id), structuredClone(p));
  const seen = new Set<string>();
  for (const p of incoming) {
    if (seen.has(String(p.id))) {
      errors.push(`product ${p.id} appears twice in the compile input`);
      continue;
    }
    seen.add(String(p.id));
    byId.set(String(p.id), structuredClone(p));
  }
  return [...byId.values()].sort((a, b) => compareStr(String(a.id), String(b.id)));
}

function compareStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * IMMUTABLE BY CONSTRUCTION. Everything reachable from the version is either freshly built
 * here or a structuredClone of the base, so freezing it cannot freeze the base — and
 * mutating it cannot reach the base.
 */
export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}
