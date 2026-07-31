/**
 * Everything the Knowledge surface computes, in one place.
 *
 * The rule this file exists to enforce: components render, they do not derive. Nothing below
 * touches React, and nothing below invents a domain rule that core already owns —
 * fact resolution, required-slot derivation and rendering are all delegated to
 * `@/core/runtime`, so the ledger view and the runtime cannot drift apart.
 *
 * The one thing this file DOES own is CONFLICT DETECTION. That is a genuine correctness
 * feature rather than a display concern: a knowledge base that contradicts itself is exactly
 * how a bot ends up confidently wrong, and the contradictions are not visible from any single
 * record. They are properties of the ledger as a whole (two revisions live at once), or of the
 * join between the ledger and the deployed version (an article needs a fact nobody attested).
 */

import {
  buildCopyIndex,
  createFactResolver,
  factsBySlot,
  formatFactValue,
  renderNodes,
  renderText,
  resolveArticleFacts,
  selectSnapshot,
} from '@/core/runtime';
import { SUBSTITUTE_MATCH_ATTRIBUTES } from '@/core/seed/products';
import type {
  ApprovedCopy,
  ArticleId,
  ArticleTemplate,
  BrainManifest,
  CopyId,
  FactId,
  FactKey,
  FactResolution,
  FactSnapshot,
  Iso8601,
  KbArticle,
  PolicyFact,
  PolicyTask,
  ProductSnapshot,
  ProvenanceSource,
  RenderedSegment,
  RevocationOverlay,
  Scenario,
  ScenarioId,
  TemplateSlot,
} from '@/core/types';
import type { WorkspaceSnapshot } from '@/lib/workspace/contract';

// ═══════════════════════════ time ═══════════════════════════

/**
 * The instant fact resolution is evaluated at.
 *
 * Deliberately NOT `Date.now()`. This surface is server-rendered and hydrated, so a wall clock
 * would produce a hydration mismatch; and the corpus is a fixed scenario dataset, so "now"
 * according to the corpus is the honest reference point. It is the newest timestamp the
 * workspace contains, and it is printed on screen rather than assumed.
 */
export function corpusNow(snapshot: WorkspaceSnapshot): Iso8601 {
  let best = snapshot.deployment.updatedAt;
  let bestMs = Date.parse(best);
  const consider = (t: Iso8601 | null) => {
    if (!t) return;
    const ms = Date.parse(t);
    if (Number.isFinite(ms) && ms > bestMs) {
      best = t;
      bestMs = ms;
    }
  };
  for (const f of snapshot.facts) consider(f.createdAt);
  for (const s of snapshot.sources) consider(s.addedAt);
  consider(snapshot.overlay.updatedAt);
  return best;
}

function toMs(t: Iso8601 | null, fallback: number): number {
  if (t === null) return fallback;
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? ms : fallback;
}

/** [effectiveFrom, effectiveTo) — from inclusive, to exclusive, null `to` = open-ended. */
function isEffectiveAt(fact: PolicyFact, atMs: number): boolean {
  return toMs(fact.effectiveFrom, -Infinity) <= atMs && atMs < toMs(fact.effectiveTo, Infinity);
}

// ═══════════════════════════ the fact ledger ═══════════════════════════

export type FactLifecycle =
  | 'live' // approved and effective right now
  | 'scheduled' // approved, effective range starts later
  | 'superseded' // a later revision replaced it
  | 'expired' // approved but its effective range has closed
  | 'revoked' // pulled by the live overlay, or written as revoked
  | 'draft';

export interface FactRevisionView {
  fact: PolicyFact;
  lifecycle: FactLifecycle;
  /** True for the single revision the runtime would resolve for this key right now. */
  isCurrent: boolean;
  /** Revision number that supersedes this one, when one does. */
  supersededByRevision: number | null;
  /** Present in the live revocation overlay. */
  revokedByOverlay: boolean;
  /** This revision is embedded in the currently deployed BrainVersion. */
  inDeployedVersion: boolean;
}

export interface FactKeyView {
  key: FactKey;
  /** Newest revision first. Insert-only, so this is the real history, not a reconstruction. */
  revisions: FactRevisionView[];
  /** The revision the runtime resolves right now, or null when the bot cannot answer. */
  current: FactRevisionView | null;
  /** Highest revision on record. Null only for a key that exists solely as a policy task. */
  latest: FactRevisionView | null;
  /** Deployed articles whose bindings require this key. */
  requiredByArticleIds: ArticleId[];
  conflictIds: string[];
  /** An open PolicyTask is the first-class "we have not written this down yet" state. */
  openPolicyTask: PolicyTask | null;
}

export function buildFactKeyViews(input: {
  facts: readonly PolicyFact[];
  overlay: RevocationOverlay;
  policyTasks: readonly PolicyTask[];
  requiredKeyToArticles: ReadonlyMap<FactKey, ArticleId[]>;
  deployedFactIds: ReadonlySet<FactId>;
  atMs: number;
}): FactKeyView[] {
  const revoked = new Set<FactId>(input.overlay.revokedFactIds);
  const byKey = new Map<FactKey, PolicyFact[]>();
  for (const fact of input.facts) {
    const list = byKey.get(fact.key);
    if (list) list.push(fact);
    else byKey.set(fact.key, [fact]);
  }

  const views: FactKeyView[] = [];
  for (const [key, facts] of byKey) {
    const ordered = [...facts].sort((a, b) => b.revision - a.revision);

    // The frozen resolution rule: approved + effective now + highest revision wins.
    const currentFact =
      ordered.find(
        (f) => f.status === 'approved' && !revoked.has(f.id) && isEffectiveAt(f, input.atMs)
      ) ?? null;

    const revisions: FactRevisionView[] = ordered.map((fact) => {
      const overlayRevoked = revoked.has(fact.id);
      const later = ordered.find((f) => f.revision > fact.revision && f.status !== 'draft');
      return {
        fact,
        lifecycle: lifecycleOf(fact, overlayRevoked, input.atMs),
        isCurrent: currentFact !== null && fact.id === currentFact.id,
        supersededByRevision:
          fact.status === 'superseded' && later ? later.revision : null,
        revokedByOverlay: overlayRevoked,
        inDeployedVersion: input.deployedFactIds.has(fact.id),
      };
    });

    views.push({
      key,
      revisions,
      current: revisions.find((r) => r.isCurrent) ?? null,
      latest: revisions[0] ?? null,
      requiredByArticleIds: input.requiredKeyToArticles.get(key) ?? [],
      conflictIds: [],
      openPolicyTask:
        input.policyTasks.find((t) => t.factKey === key && t.status === 'open') ?? null,
    });
  }

  // Keys that exist ONLY as an open policy task — demanded by shoppers, never attested.
  for (const task of input.policyTasks) {
    if (task.status !== 'open') continue;
    if (byKey.has(task.factKey)) continue;
    if (views.some((v) => v.key === task.factKey)) continue;
    views.push({
      key: task.factKey,
      revisions: [],
      current: null,
      latest: null,
      requiredByArticleIds: input.requiredKeyToArticles.get(task.factKey) ?? [],
      conflictIds: [],
      openPolicyTask: task,
    });
  }

  return views.sort((a, b) => String(a.key).localeCompare(String(b.key)));
}

function lifecycleOf(fact: PolicyFact, overlayRevoked: boolean, atMs: number): FactLifecycle {
  if (fact.status === 'revoked' || overlayRevoked) return 'revoked';
  if (fact.status === 'draft') return 'draft';
  if (fact.status === 'superseded') return 'superseded';
  if (toMs(fact.effectiveFrom, -Infinity) > atMs) return 'scheduled';
  if (atMs >= toMs(fact.effectiveTo, Infinity)) return 'expired';
  return 'live';
}

// ═══════════════════════════ conflicts ═══════════════════════════

export type ConflictKind =
  | 'overlapping_effective_range'
  | 'two_active_revisions'
  | 'required_fact_missing'
  | 'required_fact_revoked'
  | 'value_hash_mismatch'
  | 'no_resolvable_revision';

export interface Conflict {
  id: string;
  kind: ConflictKind;
  severity: 'blocking' | 'warning';
  key: FactKey;
  title: string;
  detail: string;
  /** What a merchant should do about it. Never a fabricated answer — always a next step. */
  remedy: string;
  factIds: FactId[];
  articleIds: ArticleId[];
}

export const CONFLICT_CHECKS: { kind: ConflictKind; label: string; question: string }[] = [
  {
    kind: 'overlapping_effective_range',
    label: 'Overlapping effective ranges',
    question: 'Do two approved revisions of one key claim the same stretch of time?',
  },
  {
    kind: 'two_active_revisions',
    label: 'Two active revisions',
    question: 'Is more than one revision of a key resolvable right now?',
  },
  {
    kind: 'required_fact_missing',
    label: 'Required fact missing',
    question: 'Does a deployed article bind a slot to a key nothing answers?',
  },
  {
    kind: 'required_fact_revoked',
    label: 'Required fact revoked',
    question: 'Has the live overlay pulled a fact a deployed article still needs?',
  },
  {
    kind: 'value_hash_mismatch',
    label: 'Pinned value drift',
    question: 'Does a pinned snapshot still hash to the value it carries?',
  },
  {
    kind: 'no_resolvable_revision',
    label: 'No effective revision',
    question: 'Does a key have revisions, but none approved and effective right now?',
  },
];

function detectConflicts(input: {
  keyViews: readonly FactKeyView[];
  articles: readonly ArticleView[];
  manifest: BrainManifest | null;
  overlayGeneration: number;
  atMs: number;
}): Conflict[] {
  const conflicts: Conflict[] = [];

  for (const view of input.keyViews) {
    const approved = view.revisions.filter(
      (r) => r.fact.status === 'approved' && !r.revokedByOverlay
    );

    // (1) Overlapping effective ranges within one key.
    for (let i = 0; i < approved.length; i += 1) {
      for (let j = i + 1; j < approved.length; j += 1) {
        const a = approved[i].fact;
        const b = approved[j].fact;
        const aFrom = toMs(a.effectiveFrom, -Infinity);
        const aTo = toMs(a.effectiveTo, Infinity);
        const bFrom = toMs(b.effectiveFrom, -Infinity);
        const bTo = toMs(b.effectiveTo, Infinity);
        if (aFrom < bTo && bFrom < aTo) {
          conflicts.push({
            id: `overlap:${a.id}:${b.id}`,
            kind: 'overlapping_effective_range',
            severity: 'blocking',
            key: view.key,
            title: `Two approved revisions of ${view.key} cover the same dates`,
            detail: `Revision ${a.revision} and revision ${b.revision} are both approved and their effective ranges intersect. Resolution falls back to "highest revision wins", so revision ${Math.max(a.revision, b.revision)} silently shadows the other — the ledger says two different things are true at once.`,
            remedy: `Close the effective range on revision ${Math.min(a.revision, b.revision)}, or insert a superseding revision. Fact rows are insert-only, so this is a new write, never an edit.`,
            factIds: [a.id, b.id],
            articleIds: view.requiredByArticleIds,
          });
        }
      }
    }

    // (2) More than one revision resolvable at the reference instant.
    const activeNow = approved.filter((r) => isEffectiveAt(r.fact, input.atMs));
    if (activeNow.length > 1) {
      conflicts.push({
        id: `active:${view.key}`,
        kind: 'two_active_revisions',
        severity: 'blocking',
        key: view.key,
        title: `${activeNow.length} revisions of ${view.key} are live right now`,
        detail: `Revisions ${activeNow
          .map((r) => r.fact.revision)
          .sort((a, b) => a - b)
          .join(', ')} are all approved and all effective at the reference instant. The runtime resolves the highest, but the other approvals remain in force on paper.`,
        remedy: 'Supersede every revision except the one you intend the bot to quote.',
        factIds: activeNow.map((r) => r.fact.id),
        articleIds: view.requiredByArticleIds,
      });
    }

    // (6) The key exists, but nothing about it is resolvable — and something needs it.
    if (
      view.revisions.length > 0 &&
      view.current === null &&
      view.requiredByArticleIds.length > 0 &&
      !view.revisions.some((r) => r.revokedByOverlay)
    ) {
      conflicts.push({
        id: `unresolvable:${view.key}`,
        kind: 'no_resolvable_revision',
        severity: 'blocking',
        key: view.key,
        title: `${view.key} has revisions but none is effective`,
        detail: `Every revision of this key is superseded, expired, draft or scheduled, yet ${view.requiredByArticleIds.length} deployed article${view.requiredByArticleIds.length === 1 ? '' : 's'} still bind${view.requiredByArticleIds.length === 1 ? 's' : ''} to it.`,
        remedy: 'Attest a current revision, or unbind the slot in a patch. Until then the bot abstains on this topic.',
        factIds: view.revisions.map((r) => r.fact.id),
        articleIds: view.requiredByArticleIds,
      });
    }
  }

  // (3)(4) Join between the deployed version and the ledger: an article that cannot render.
  for (const article of input.articles) {
    for (const resolution of article.resolutions) {
      if (resolution.failure === null) continue;
      if (resolution.failure === 'revoked') {
        const snapshot = input.manifest ? selectSnapshot(input.manifest, resolution.key) : null;
        conflicts.push({
          id: `revoked:${article.article.id}:${resolution.slot}`,
          kind: 'required_fact_revoked',
          severity: 'blocking',
          key: resolution.key,
          title: `"${article.article.title}" needs a revoked fact`,
          detail: `Slot "${resolution.slot}" binds to ${resolution.key}, which revocation overlay generation ${input.overlayGeneration} has pulled. The article cannot render, so the bot abstains on this topic — correct behaviour, not an error.`,
          remedy: 'Attest a replacement revision, then compile and promote it. Abstention holds until then.',
          factIds: snapshot ? [snapshot.factId] : [],
          articleIds: [article.article.id],
        });
      } else if (resolution.failure === 'hash_mismatch') {
        const snapshot = input.manifest ? selectSnapshot(input.manifest, resolution.key) : null;
        conflicts.push({
          id: `hash:${article.article.id}:${resolution.slot}`,
          kind: 'value_hash_mismatch',
          severity: 'blocking',
          key: resolution.key,
          title: `Pinned value for ${resolution.key} no longer matches its hash`,
          detail:
            'The snapshot embedded in the deployed version does not hash to the value it carries. A value changed under a pinned revision, which is exactly the drift content-addressing exists to catch.',
          remedy: 'Recompile the version from the ledger. Do not promote anything until the hash agrees.',
          factIds: snapshot ? [snapshot.factId] : [],
          articleIds: [article.article.id],
        });
      } else {
        conflicts.push({
          id: `missing:${article.article.id}:${resolution.slot}`,
          kind: 'required_fact_missing',
          severity: 'blocking',
          key: resolution.key,
          title: `"${article.article.title}" needs a fact nobody has attested`,
          detail: `Slot "${resolution.slot}" binds to ${resolution.key}, and the deployed version carries no usable snapshot for it. Every question this article answers is currently unanswerable.`,
          remedy: 'Open a policy task and get the answer attested. The bot keeps abstaining until it is.',
          factIds: [],
          articleIds: [article.article.id],
        });
      }
    }
  }

  return conflicts;
}

// ═══════════════════════════ articles ═══════════════════════════

export type PreviewPartKind = 'copy' | 'fact' | 'product' | 'unresolved';

export interface PreviewPart {
  index: number;
  kind: PreviewPartKind;
  /** The literal characters this part contributes to the shopper's sentence. */
  text: string;
  /** Short attribution chip, e.g. `cp.returns.intro` or `returns.window r2`. */
  label: string;
  detail: string;
  copyId?: CopyId;
  slot?: TemplateSlot;
  factKey?: FactKey;
  revision?: number;
  failure?: NonNullable<FactResolution['failure']>;
}

export interface ArticleView {
  article: KbArticle;
  template: ArticleTemplate | null;
  /** Slot → bound key, in template order. */
  bindings: { slot: TemplateSlot; key: FactKey | null; accepts: readonly string[] }[];
  requiredKeys: FactKey[];
  resolutions: FactResolution[];
  /** True when every required fact resolves and the sentence can actually be produced. */
  answerable: boolean;
  parts: PreviewPart[];
  /**
   * The exact string a shopper would receive, produced by the trusted renderer itself —
   * non-null only when this surface was able to call `renderNodes`/`renderText` for real.
   */
  composedText: string | null;
  /** True when `composedText` came from core's renderer rather than this file's walk. */
  verifiedByRenderer: boolean;
  /** Product slots are bound at decision time, so a static preview cannot fill them. */
  hasProductSlots: boolean;
}

function buildArticleViews(input: {
  manifest: BrainManifest;
  overlay: RevocationOverlay;
}): ArticleView[] {
  const { manifest, overlay } = input;
  const templates = new Map<string, ArticleTemplate>(
    manifest.templates.map((t) => [String(t.id), t])
  );
  const copyIndex = buildCopyIndex(manifest.copy);
  const resolver = createFactResolver(manifest, overlay);

  return [...manifest.articles]
    .sort((a, b) => String(a.topic).localeCompare(String(b.topic)) || String(a.id).localeCompare(String(b.id)))
    .map((article) => {
      const template = templates.get(String(article.templateId)) ?? null;
      if (!template) {
        return {
          article,
          template: null,
          bindings: [],
          requiredKeys: [],
          resolutions: [],
          answerable: false,
          parts: [],
          composedText: null,
          verifiedByRenderer: false,
          hasProductSlots: false,
        } satisfies ArticleView;
      }

      const resolutions = resolveArticleFacts(article, template, resolver);
      const answerable = resolutions.every((r) => r.failure === null);
      const hasProductSlots = template.nodes.some((n) => n.kind === 'product');
      const bySlot = new Map(resolutions.map((r) => [String(r.slot), r]));

      const parts = template.nodes.map<PreviewPart>((node, index) => {
        if (node.kind === 'copy') {
          const approved = copyIndex.get(node.copyId);
          return {
            index,
            kind: 'copy',
            text: approved?.text ?? '',
            label: String(node.copyId),
            detail: approved
              ? 'Reviewed copy block. Code-owned; merchants select it, they cannot write it.'
              : 'Copy id is not present in this version — the article would fail to render.',
            copyId: node.copyId,
          };
        }
        if (node.kind === 'fact') {
          const resolution = bySlot.get(String(node.slot));
          const snapshot = resolution?.resolved ?? null;
          if (snapshot) {
            return {
              index,
              kind: 'fact',
              text: formatFactValue(snapshot.value),
              label: `${snapshot.key} r${snapshot.revision}`,
              detail: `Cited fact, resolved from the pinned snapshot in this version. Provenance: ${snapshot.provenance.kind.replace(/_/g, ' ')}.`,
              slot: node.slot,
              factKey: snapshot.key,
              revision: snapshot.revision,
            };
          }
          return {
            index,
            kind: 'unresolved',
            text: '',
            label: resolution ? String(resolution.key) : String(node.slot),
            detail:
              resolution?.failure === 'revoked'
                ? 'This fact was revoked by the live overlay. The sentence cannot be completed, so the bot abstains.'
                : resolution?.failure === 'hash_mismatch'
                  ? 'The pinned snapshot no longer hashes to its own value, so it is not trusted.'
                  : 'No authorized fact answers this slot, so the sentence cannot be completed.',
            slot: node.slot,
            factKey: resolution?.key,
            failure: resolution?.failure ?? 'missing',
          };
        }
        return {
          index,
          kind: 'product',
          text: `«${node.field}»`,
          label: `${node.slot}.${node.field}`,
          detail:
            'Product field, pinned to a ProductSnapshot at decision time. A static preview has no product in hand, so the placeholder stands in for it.',
          slot: node.slot,
        };
      });

      // When every fact resolves and no product slot is involved, produce the sentence with
      // the REAL renderer rather than describing it — so the preview cannot flatter itself.
      let composedText: string | null = null;
      let verifiedByRenderer = false;
      if (answerable && !hasProductSlots) {
        try {
          const segments: RenderedSegment[] = renderNodes(template.nodes, {
            copy: copyIndex,
            facts: factsBySlot(resolutions),
            products: new Map<TemplateSlot, ProductSnapshot>(),
          });
          composedText = renderText(segments);
          verifiedByRenderer = true;
        } catch {
          composedText = null;
          verifiedByRenderer = false;
        }
      }
      if (composedText === null && answerable) {
        composedText = parts.map((p) => p.text).join('');
      }

      const declared = new Map(template.factSlots.map((s) => [String(s.slot), s.accepts]));
      const bindings = resolutions.map((r) => ({
        slot: r.slot,
        key: article.factBindings[r.slot] ?? null,
        accepts: declared.get(String(r.slot)) ?? [],
      }));

      return {
        article,
        template,
        bindings,
        requiredKeys: Array.from(new Set(resolutions.map((r) => r.key))).filter(
          (k) => String(k) !== '(unbound)'
        ),
        resolutions,
        answerable,
        parts,
        composedText,
        verifiedByRenderer,
        hasProductSlots,
      } satisfies ArticleView;
    });
}

// ═══════════════════════════ sources ═══════════════════════════

export interface SourceView {
  source: ProvenanceSource;
  /** Facts whose provenance points at this source. */
  facts: PolicyFact[];
  liveFactCount: number;
}

export interface AttestationView {
  actorId: string;
  facts: PolicyFact[];
}

function sourceIdOf(fact: PolicyFact): string | null {
  const p = fact.provenance;
  return p.kind === 'approved_document' || p.kind === 'commerce_record' ? String(p.sourceId) : null;
}

// ═══════════════════════════ catalog ═══════════════════════════

export interface ProductView {
  product: ProductSnapshot;
  outOfStock: boolean;
  lowStock: boolean;
  /**
   * In-stock products that preserve every substitution invariant — the attributes a
   * replacement may not change. An empty list on an out-of-stock item is the honest
   * "we have nothing to offer" case, and the bot declines rather than substituting badly.
   */
  alternatives: ProductSnapshot[];
}

const LOW_STOCK_THRESHOLD = 10;

function buildProductViews(products: readonly ProductSnapshot[]): ProductView[] {
  const sorted = [...products].sort((a, b) => String(a.sku).localeCompare(String(b.sku)));
  return sorted.map((product) => {
    const outOfStock = product.stockQty <= 0;
    return {
      product,
      outOfStock,
      lowStock: !outOfStock && product.stockQty < LOW_STOCK_THRESHOLD,
      alternatives: outOfStock
        ? sorted.filter(
            (candidate) =>
              candidate.id !== product.id &&
              candidate.stockQty > 0 &&
              SUBSTITUTE_MATCH_ATTRIBUTES.every(
                (attr) => candidate.attributes[attr] === product.attributes[attr]
              )
          )
        : [],
    };
  });
}

// ═══════════════════════════ approved copy ═══════════════════════════

export interface CopyView {
  copy: ApprovedCopy;
  usedBy: { templateId: string; templateName: string }[];
}

function buildCopyViews(manifest: BrainManifest | null): CopyView[] {
  if (!manifest) return [];
  const usage = new Map<string, { templateId: string; templateName: string }[]>();
  for (const template of manifest.templates) {
    for (const node of template.nodes) {
      if (node.kind !== 'copy') continue;
      const list = usage.get(String(node.copyId)) ?? [];
      if (!list.some((u) => u.templateId === String(template.id))) {
        list.push({ templateId: String(template.id), templateName: template.name });
      }
      usage.set(String(node.copyId), list);
    }
  }
  return [...manifest.copy]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((copy) => ({ copy, usedBy: usage.get(String(copy.id)) ?? [] }));
}

// ═══════════════════════════ revocation impact ═══════════════════════════

export interface ImpactedQuestion {
  scenarioId: ScenarioId;
  scenarioName: string;
  question: string;
  /** Why this scenario breaks: it asserts the fact, or asserts the article that needs it. */
  because: 'cites_fact' | 'cites_article';
}

export interface RevocationImpact {
  fact: PolicyFact;
  alreadyRevoked: boolean;
  /** Deployed articles that stop rendering the moment this fact is pulled. */
  articles: ArticleView[];
  /** Frozen-suite scenarios whose assertions depend on the fact or one of those articles. */
  questions: ImpactedQuestion[];
  generationBefore: number;
  generationAfter: number;
  /** True when the deployed version does not embed this revision at all. */
  notInDeployedVersion: boolean;
}

export function buildRevocationImpact(input: {
  fact: PolicyFact;
  model: KnowledgeModel;
  scenarios: readonly Scenario[];
}): RevocationImpact {
  const { fact, model } = input;
  const alreadyRevoked = model.overlay.revokedFactIds.includes(fact.id);

  const inVersion = model.deployedFactIds.has(fact.id);
  const articles = model.articles.filter((view) =>
    view.resolutions.some((r) => r.resolved !== null && r.resolved.factId === fact.id)
  );
  const articleIds = new Set(articles.map((a) => String(a.article.id)));

  const questions: ImpactedQuestion[] = [];
  for (const scenario of input.scenarios) {
    let because: ImpactedQuestion['because'] | null = null;
    for (const scoped of scenario.assertions) {
      const a = scoped.assertion;
      if (a.kind === 'must_cite_fact' && a.factKey === fact.key) because = 'cites_fact';
      else if (a.kind === 'must_cite_article' && articleIds.has(String(a.articleId))) {
        because = because ?? 'cites_article';
      }
    }
    if (because === null) continue;
    questions.push({
      scenarioId: scenario.id,
      scenarioName: scenario.name,
      question: scenario.shopperUtterances[0] ?? scenario.name,
      because,
    });
  }

  return {
    fact,
    alreadyRevoked,
    articles,
    questions,
    generationBefore: model.overlay.generation,
    generationAfter: alreadyRevoked ? model.overlay.generation : model.overlay.generation + 1,
    notInDeployedVersion: !inVersion,
  };
}

// ═══════════════════════════ the assembled model ═══════════════════════════

export interface KnowledgeModel {
  asOf: Iso8601;
  atMs: number;
  overlay: RevocationOverlay;
  manifest: BrainManifest | null;
  versionLabel: string | null;
  versionId: string | null;
  manifestHash: string | null;
  deployedFactIds: ReadonlySet<FactId>;

  factKeys: FactKeyView[];
  conflicts: Conflict[];
  articles: ArticleView[];
  sources: SourceView[];
  attestations: AttestationView[];
  products: ProductView[];
  copy: CopyView[];
  openPolicyTasks: PolicyTask[];

  counts: {
    factKeys: number;
    liveFacts: number;
    revisions: number;
    revokedFacts: number;
    sources: number;
    articles: number;
    unanswerableArticles: number;
    products: number;
    outOfStock: number;
    copyBlocks: number;
    conflicts: number;
  };
}

export function buildKnowledgeModel(
  snapshot: WorkspaceSnapshot,
  deployedVersionManifest: BrainManifest | null,
  version: { id: string; label: string; manifestHash: string } | null
): KnowledgeModel {
  const asOf = corpusNow(snapshot);
  const atMs = Date.parse(asOf);
  const manifest = deployedVersionManifest;

  const deployedFactIds = new Set<FactId>(
    (manifest?.facts ?? []).map((f: FactSnapshot) => f.factId)
  );

  const articles = manifest ? buildArticleViews({ manifest, overlay: snapshot.overlay }) : [];

  const requiredKeyToArticles = new Map<FactKey, ArticleId[]>();
  for (const view of articles) {
    for (const key of view.requiredKeys) {
      const list = requiredKeyToArticles.get(key) ?? [];
      list.push(view.article.id);
      requiredKeyToArticles.set(key, list);
    }
  }

  const factKeys = buildFactKeyViews({
    facts: snapshot.facts,
    overlay: snapshot.overlay,
    policyTasks: snapshot.policyTasks,
    requiredKeyToArticles,
    deployedFactIds,
    atMs,
  });

  const conflicts = detectConflicts({
    keyViews: factKeys,
    articles,
    manifest,
    overlayGeneration: snapshot.overlay.generation,
    atMs,
  });
  for (const view of factKeys) {
    view.conflictIds = conflicts.filter((c) => c.key === view.key).map((c) => c.id);
  }

  const sources: SourceView[] = [...snapshot.sources]
    .sort((a, b) => String(a.label).localeCompare(String(b.label)))
    .map((source) => {
      const facts = snapshot.facts.filter((f) => sourceIdOf(f) === String(source.id));
      return {
        source,
        facts,
        liveFactCount: facts.filter(
          (f) => f.status === 'approved' && !snapshot.overlay.revokedFactIds.includes(f.id)
        ).length,
      };
    });

  const attestationsByActor = new Map<string, PolicyFact[]>();
  for (const fact of snapshot.facts) {
    if (fact.provenance.kind !== 'merchant_attestation') continue;
    const actor = String(fact.provenance.attestedBy);
    const list = attestationsByActor.get(actor) ?? [];
    list.push(fact);
    attestationsByActor.set(actor, list);
  }
  const attestations: AttestationView[] = [...attestationsByActor.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([actorId, facts]) => ({ actorId, facts }));

  const products = buildProductViews(snapshot.products);
  const copy = buildCopyViews(manifest);

  return {
    asOf,
    atMs,
    overlay: snapshot.overlay,
    manifest,
    versionLabel: version?.label ?? null,
    versionId: version?.id ?? null,
    manifestHash: version?.manifestHash ?? null,
    deployedFactIds,
    factKeys,
    conflicts,
    articles,
    sources,
    attestations,
    products,
    copy,
    openPolicyTasks: snapshot.policyTasks.filter((t) => t.status === 'open'),
    counts: {
      factKeys: factKeys.length,
      liveFacts: factKeys.filter((v) => v.current !== null).length,
      revisions: snapshot.facts.length,
      revokedFacts: factKeys.reduce(
        (n, v) => n + v.revisions.filter((r) => r.lifecycle === 'revoked').length,
        0
      ),
      sources: sources.length,
      articles: articles.length,
      unanswerableArticles: articles.filter((a) => !a.answerable).length,
      products: products.length,
      outOfStock: products.filter((p) => p.outOfStock).length,
      copyBlocks: copy.length,
      conflicts: conflicts.length,
    },
  };
}
