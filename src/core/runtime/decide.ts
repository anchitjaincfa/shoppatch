/**
 * The decision policy.
 *
 * One pure function from (immutable manifest snapshot, live revocation overlay, conversation
 * state, message) to (state transition, DecisionFrame). The precedence order below is the
 * product's actual behavioural contract, so it is written once, here, in order:
 *
 *   a. ESCALATION   — an escalation trigger matched. Nothing else is considered.
 *   b. OBJECTION    — answerable ONLY from ObjectionSpec.requiredFactKey. Unresolvable -> abstain.
 *   c. CLARIFY      — a playbook is active and a declared constraint is still unknown. Ask the
 *                     first missing one, using that slot's reviewed question copy.
 *   d. PRODUCT      — all declared constraints known: match the catalog; out-of-stock exact
 *                     match may be answered with an in-stock alternative that still satisfies
 *                     every declared constraint.
 *   e. RETRIEVAL    — BM25 over articles, gated by answerThreshold and ambiguityMargin, then
 *                     fact resolution, then the trusted renderer, then guardrails.
 *
 * Every path that does not answer abstains from APPROVED FALLBACK COPY and emits
 * `{kind:'abstention'}` — silence, invented text and unlabelled non-answers are all excluded.
 */

import { ENGINE } from '@/core/engine-version';
import { templateSlot } from '@/core/ids';
import type {
  ApprovedCopy,
  ArticleId,
  BrainManifest,
  CopyId,
  DecisionFrame,
  FactResolution,
  FactSnapshot,
  GapReasonCode,
  Outcome,
  PerformedAction,
  ProductCandidate,
  ProductSnapshot,
  ReasonCode,
  RenderNode,
  RenderedSegment,
  RetrievalCandidate,
  RuntimeInput,
  RuntimeOutput,
  SlotName,
  TemplateSlot,
} from '@/core/types';
import { deriveActs } from './acts';
import {
  copyForRole,
  fallbackCopyFor,
  optionalCopyForRole,
  type CopyOverrides,
} from './copy';
import { RuntimeManifestError } from './errors';
import {
  createFactResolver,
  factsBySlot,
  firstFailure,
  gapReasonForFailure,
  resolveArticleFacts,
  type FactResolver,
} from './facts';
import { applyGuardrails, type GuardrailVerdict } from './guardrails';
import { classifyIntent } from './intent';
import { manifestErrors, validateManifest, type ManifestIssue } from './validate';
import { matchProducts, type SubstitutionPolicy } from './products';
import { buildCopyIndex, citationsOf, renderNodes, renderText, type RenderContext } from './render';
import { buildSearchIndex, compareIds, searchArticles, type SearchIndex } from './retrieval';
import { extractSlots, sortRecord } from './slots';

export interface RuntimeOptions {
  /** Pass a memoized index to avoid rebuilding per turn. Purely a performance affordance. */
  index?: SearchIndex;
  /**
   * Pre-computed validation, so a caller that already validated at compile time does not pay
   * for it every turn. Semantics are identical either way — the runtime refuses to answer from
   * a manifest with `error`-severity issues.
   */
  validation?: readonly ManifestIssue[];
  /**
   * Which attributes a substitute must preserve. See SubstitutionPolicy: the default refuses
   * almost every substitution, because the frozen contract gives the merchant nowhere to
   * declare this and guessing produces exactly the "here's a wide fit instead" failure.
   */
  substitution?: SubstitutionPolicy;
  /**
   * Explicit CopyId per role, for a compiler whose registry uses neither shipped naming
   * convention. Always preferred over the convention table — no guessing.
   */
  copy?: CopyOverrides;
}

/** Template slots used by code-assembled node lists (product answers, bare objections). */
const SYNTHETIC_PRODUCT_SLOT: TemplateSlot = templateSlot('__product');
const SYNTHETIC_FACT_SLOT: TemplateSlot = templateSlot('__fact');

/**
 * Template topics a compiled manifest can use to supply its own reviewed product-answer
 * templates. Listed most-specific first; the first topic present in the manifest wins.
 */
export const PRODUCT_TEMPLATE_TOPICS: Readonly<Record<'recommendation' | 'alternative', readonly string[]>> = {
  recommendation: ['product_recommendation', 'recommendation'],
  alternative: ['product_alternative', 'out_of_stock', 'stock'],
};

/** Everything a branch has to decide. Assembled into a DecisionFrame by `finish`. */
interface Emission {
  outcome: Outcome;
  reasonCode: ReasonCode;
  segments: RenderedSegment[];
  actions: PerformedAction[];
  askedSlot?: SlotName | null;
  escalationTriggerId?: string | null;
  selectedArticleId?: ArticleId | null;
  factResolutions?: FactResolution[];
  productCandidates?: ProductCandidate[];
  firedGuardrail?: DecisionFrame['firedGuardrail'];
  eligibility?: ReadonlyMap<ArticleId, RetrievalCandidate['eligibility']>;
  handledObjection?: string | null;
}

/**
 * Entry point. Two things happen here that never happen deeper in:
 *
 *  1. THE MANIFEST IS VALIDATED. `error`-severity issues (duplicate ids, a rendered fact slot
 *     nobody declared, a missing copy reference) mean the knowledge base is not fit to answer
 *     from, so every turn abstains until it is fixed.
 *  2. A RuntimeManifestError IS CONVERTED TO AN ABSTENTION. The renderer throws rather than
 *     emit something it cannot vouch for; that must never surface as an exception in a caller's
 *     chat loop. Genuine programming errors are deliberately NOT caught — a bug must not be
 *     able to disguise itself as an honest abstention.
 */
export function decideTurn(input: RuntimeInput, options: RuntimeOptions = {}): RuntimeOutput {
  const issues = options.validation ?? validateManifest(input.manifest);
  if (manifestErrors(issues).length > 0) return failClosed(input);
  try {
    return decideValidTurn(input, options);
  } catch (error) {
    if (error instanceof RuntimeManifestError) return failClosed(input);
    throw error;
  }
}

/**
 * The last line of defence: a complete, honest frame built without touching anything that could
 * fail. If even the approved fallback copy is unavailable, this emits ZERO segments and an empty
 * renderedText — a caller showing nothing is recoverable, a caller showing invented text is not.
 */
function failClosed(input: RuntimeInput): RuntimeOutput {
  const reason: GapReasonCode = 'missing_required_fact';
  const actions: PerformedAction[] = [{ kind: 'abstention', reason }];

  let segments: RenderedSegment[] = [];
  try {
    const copy = fallbackCopyFor(buildCopyIndex(input.manifest.copy), reason);
    segments = renderNodes([{ kind: 'copy', copyId: copy.id }], {
      copy: buildCopyIndex(input.manifest.copy),
      facts: new Map(),
      products: new Map(),
    });
  } catch {
    segments = [];
  }

  const threshold = Number.isFinite(input.manifest.retrieval?.answerThreshold)
    ? input.manifest.retrieval.answerThreshold
    : 0;

  return {
    stateAfter: {
      activePlaybookId: input.stateBefore.activePlaybookId,
      slots: sortRecord(input.stateBefore.slots),
      turnNumber: input.stateBefore.turnNumber + 1,
      handledObjections: [...input.stateBefore.handledObjections].sort(compareIds),
    },
    frame: {
      intent: 'unknown',
      playbookId: null,
      objections: [],
      requiredSlots: [],
      slotsBefore: sortRecord(input.stateBefore.slots),
      slotUpdates: [],
      slotsAfter: sortRecord(input.stateBefore.slots),
      missingSlots: [],
      outcome: 'abstain',
      reasonCode: reason,
      retrieval: {
        candidates: [],
        topScore: null,
        secondScore: null,
        threshold,
        selectedArticleId: null,
        factResolutions: [],
      },
      productCandidates: [],
      actions,
      acts: deriveActs(actions),
      askedSlot: null,
      escalationTriggerId: null,
      firedGuardrail: null,
      segments,
      renderedText: renderText(segments),
      engine: ENGINE,
      engineMode: 'deterministic',
    },
  };
}

function decideValidTurn(input: RuntimeInput, options: RuntimeOptions): RuntimeOutput {
  const { manifest, overlay, stateBefore, shopperMessage } = input;

  const copyIndex = buildCopyIndex(manifest.copy);
  const resolver = createFactResolver(manifest, overlay);
  const index = options.index ?? buildSearchIndex(manifest);
  const copyOverrides = options.copy ?? {};
  const scored = searchArticles(index, shopperMessage, manifest.retrieval);

  const intent = classifyIntent(manifest, stateBefore, shopperMessage);
  const playbook = intent.playbook;
  const slotSpecs = playbook?.requiredSlots ?? [];
  const slots = extractSlots(slotSpecs, stateBefore.slots, shopperMessage);

  // Product candidates evaluated by branch (d). Kept even when that branch declines to answer,
  // so the trace still shows what the catalog was asked and why nothing qualified.
  let evaluatedProducts: ProductCandidate[] = [];

  const declaredSlots = playbook?.requireSlotsBeforeRecommend ?? [];
  const missingSlots = declaredSlots.filter(
    (name) => typeof slots.slotsAfter[name] !== 'string' || slots.slotsAfter[name].length === 0
  );

  /** Turn an Emission into the full frame + state transition. */
  const finish = (emission: Emission): RuntimeOutput => {
    const eligibility = emission.eligibility ?? new Map<ArticleId, RetrievalCandidate['eligibility']>();
    const candidates: RetrievalCandidate[] = scored.map((s) => ({
      articleId: s.articleId,
      score: s.score,
      matchedTerms: s.matchedTerms,
      eligibility:
        eligibility.get(s.articleId) ??
        (s.score >= manifest.retrieval.answerThreshold ? 'eligible' : 'below_threshold'),
    }));

    const actions = emission.actions;
    const segments = emission.segments;
    const handled = new Set(stateBefore.handledObjections);
    if (emission.handledObjection) handled.add(emission.handledObjection);

    const frame: DecisionFrame = {
      intent: intent.intent,
      playbookId: playbook?.id ?? null,
      objections: intent.objections.map((o) => ({ label: o.label, matchedCues: o.matchedCues })),
      requiredSlots: slotSpecs.map((s) => s.name),
      slotsBefore: sortRecord(stateBefore.slots),
      slotUpdates: slots.updates,
      slotsAfter: slots.slotsAfter,
      missingSlots,
      outcome: emission.outcome,
      reasonCode: emission.reasonCode,
      retrieval: {
        candidates,
        // Never a sentinel: no candidate means there is no score, and `null` says so.
        topScore: scored.length > 0 ? scored[0].score : null,
        secondScore: scored.length > 1 ? scored[1].score : null,
        threshold: manifest.retrieval.answerThreshold,
        selectedArticleId: emission.selectedArticleId ?? null,
        factResolutions: emission.factResolutions ?? [],
      },
      productCandidates: emission.productCandidates ?? evaluatedProducts,
      actions,
      // Derived, never assigned. See acts.ts.
      acts: deriveActs(actions),
      askedSlot: emission.askedSlot ?? null,
      escalationTriggerId: emission.escalationTriggerId ?? null,
      firedGuardrail: emission.firedGuardrail ?? null,
      segments,
      // The invariant is the definition, not a check performed afterwards.
      renderedText: renderText(segments),
      engine: ENGINE,
      engineMode: 'deterministic',
    };

    return {
      stateAfter: {
        activePlaybookId: playbook?.id ?? null,
        slots: slots.slotsAfter,
        turnNumber: stateBefore.turnNumber + 1,
        handledObjections: [...handled].sort(compareIds),
      },
      frame,
    };
  };

  const ctx = (
    facts: ReadonlyMap<TemplateSlot, FactSnapshot> = new Map(),
    products: ReadonlyMap<TemplateSlot, ProductSnapshot> = new Map()
  ): RenderContext => ({ copy: copyIndex, facts, products });

  const copySegments = (copy: ApprovedCopy): RenderedSegment[] =>
    renderNodes([{ kind: 'copy', copyId: copy.id }], ctx());

  /**
   * An abstention's REASON is evidence (it becomes a GapEvent and drives the patch queue), so a
   * manifest that cannot supply the fallback wording must not also destroy the reason. The turn
   * still abstains, honestly labelled, with no text rather than invented text.
   */
  const abstentionSegments = (reason: GapReasonCode): RenderedSegment[] => {
    try {
      return copySegments(fallbackCopyFor(copyIndex, reason, copyOverrides));
    } catch (error) {
      if (error instanceof RuntimeManifestError) return [];
      throw error;
    }
  };

  const abstain = (
    reason: GapReasonCode,
    extra: Omit<Emission, 'outcome' | 'reasonCode' | 'segments' | 'actions'> = {}
  ): RuntimeOutput =>
    finish({
      ...extra,
      outcome: 'abstain',
      reasonCode: reason,
      segments: abstentionSegments(reason),
      actions: [{ kind: 'abstention', reason }],
    });

  /** A fired guardrail replaces the whole turn — it never edits or sanitizes text. */
  const blocked = (verdict: GuardrailVerdict, extra: Partial<Emission>): RuntimeOutput => {
    const reason: GapReasonCode = verdict.gapReason ?? 'missing_required_fact';
    return finish({
      ...extra,
      outcome: 'abstain',
      // CONTRACT NOTE: 'guardrail_block' is a ReasonCode but not a GapReasonCode, so the frame
      // reports the guardrail while the abstention action carries the honest underlying gap.
      reasonCode: 'guardrail_block',
      segments: (() => {
        try {
          return copySegments(copyForRole(copyIndex, 'fallback.guardrail_block', copyOverrides));
        } catch (error) {
          if (error instanceof RuntimeManifestError) return [];
          throw error;
        }
      })(),
      actions: [{ kind: 'abstention', reason }],
      firedGuardrail: verdict.fired,
      factResolutions: [...(extra.factResolutions ?? []), ...verdict.consulted],
    });
  };

  // ── (a) escalation ────────────────────────────────────────────────────────────────────
  if (intent.escalation) {
    const { trigger } = intent.escalation;
    return finish({
      outcome: 'escalate',
      reasonCode: 'escalation_trigger',
      // NOTE: EscalationTrigger.reason is merchant-authored and therefore NOT renderable. It
      // travels on the action, for the human picking the conversation up — never to the shopper.
      segments: copySegments(copyForRole(copyIndex, 'escalation', copyOverrides)),
      actions: [{ kind: 'escalation', triggerId: trigger.id, reason: trigger.reason }],
      escalationTriggerId: trigger.id,
    });
  }

  // ── (b) objection ─────────────────────────────────────────────────────────────────────
  if (intent.objections.length > 0) {
    const objection = intent.objections[0];
    const key = objection.spec.requiredFactKey;
    const resolution = resolver.resolveKey(key);
    if (resolution.resolved === null) {
      // The objection has exactly one authorized answer and we do not have it.
      return abstain('objection_requires_fact', { factResolutions: [resolution] });
    }

    // Prefer an article that already binds this fact: it renders the merchant's reviewed
    // sentence around the value instead of a bare figure.
    const article = [...manifest.articles]
      .sort((a, b) => compareIds(a.id, b.id))
      .find((a) => Object.values(a.factBindings).includes(key));
    const template = article
      ? (manifest.templates.find((t) => t.id === article.templateId) ?? null)
      : null;

    let segments: RenderedSegment[];
    let resolutions: FactResolution[];
    let selectedArticleId: ArticleId | null = null;
    let topic: string | null = null;

    if (article && template) {
      resolutions = resolveArticleFacts(article, template, resolver);
      if (firstFailure(resolutions) !== null) {
        return abstain('objection_requires_fact', { factResolutions: resolutions });
      }
      segments = renderNodes(template.nodes, ctx(factsBySlot(resolutions)));
      selectedArticleId = article.id;
      topic = article.topic;
    } else {
      resolutions = [resolution];
      const nodes: RenderNode[] = [
        { kind: 'copy', copyId: copyForRole(copyIndex, 'objection.intro', copyOverrides).id },
        { kind: 'fact', slot: SYNTHETIC_FACT_SLOT },
      ];
      segments = renderNodes(
        nodes,
        ctx(new Map([[SYNTHETIC_FACT_SLOT, resolution.resolved]]))
      );
    }

    const verdict = applyGuardrails(manifest.guardrails, {
      segments,
      articleTopic: topic,
      resolver,
    });
    if (verdict.fired) {
      return blocked(verdict, { selectedArticleId, factResolutions: resolutions });
    }

    return finish({
      outcome: 'respond',
      reasonCode: 'answered_from_article',
      segments,
      actions: [
        {
          kind: 'objection_handled',
          label: objection.label,
          citations: citationsOf(segments),
        },
      ],
      selectedArticleId,
      factResolutions: [...resolutions, ...verdict.consulted],
      handledObjection: objection.label,
      eligibility: selectedArticleId
        ? new Map([[selectedArticleId, 'eligible' as const]])
        : undefined,
    });
  }

  // ── (c) clarify ───────────────────────────────────────────────────────────────────────
  if (playbook && missingSlots.length > 0) {
    const slot = missingSlots[0];
    const spec = playbook.requiredSlots.find((s) => s.name === slot);
    if (!spec) {
      throw new RuntimeManifestError(
        `playbook '${playbook.id}' requires slot '${slot}' before recommending but declares no SlotSpec for it`
      );
    }
    const question = copyIndex.get(spec.questionCopyId);
    if (!question) {
      throw new RuntimeManifestError(
        `slot '${slot}' asks with unknown CopyId '${spec.questionCopyId}'`
      );
    }
    return finish({
      outcome: 'clarify',
      reasonCode: 'slot_missing',
      segments: copySegments(question),
      actions: [{ kind: 'slot_question', slot, copyId: question.id }],
      askedSlot: slot,
    });
  }

  // ── (d) product ───────────────────────────────────────────────────────────────────────
  if (playbook && declaredSlots.length > 0 && missingSlots.length === 0) {
    const match = matchProducts({
      products: manifest.products,
      playbook,
      slots: slots.slotsAfter,
      query: shopperMessage,
      substitution: options.substitution,
    });
    evaluatedProducts = match.candidates;

    const chosen: { product: ProductSnapshot; kind: 'recommendation' | 'alternative' } | null =
      match.recommended
        ? { product: match.recommended, kind: 'recommendation' }
        : match.alternative
          ? { product: match.alternative, kind: 'alternative' }
          : null;

    if (chosen) {
      const segments = renderProductAnswer({
        manifest,
        copyIndex,
        overrides: copyOverrides,
        kind: chosen.kind,
        offered: chosen.product,
        // Only meaningful for an alternative: the thing the shopper actually asked for, which
        // a two-slot reviewed template names before offering the substitute.
        requested: match.outOfStockExact,
        ctx,
      });
      const verdict = applyGuardrails(manifest.guardrails, {
        segments,
        articleTopic: null,
        resolver,
      });
      if (verdict.fired) return blocked(verdict, { productCandidates: match.candidates });

      const action: PerformedAction =
        chosen.kind === 'recommendation'
          ? {
              kind: 'recommendation',
              productId: chosen.product.id,
              productRevision: chosen.product.revision,
            }
          : {
              kind: 'alternative',
              productId: chosen.product.id,
              productRevision: chosen.product.revision,
              // Evidence, not a promise: the stock reading at the moment of the decision.
              stockQtyAtDecision: chosen.product.stockQty,
            };

      return finish({
        outcome: 'respond',
        reasonCode:
          chosen.kind === 'recommendation'
            ? 'answered_from_product'
            : 'out_of_stock_offered_alternative',
        segments,
        actions: [action],
        productCandidates: match.candidates,
        factResolutions: verdict.consulted,
      });
    }

    if (match.outOfStockExact) {
      return abstain('out_of_stock_no_alternative', { productCandidates: match.candidates });
    }
    // No product satisfies the shopper's answers at all — fall through to retrieval rather
    // than pretend the catalog was the question.
  }

  // ── (e) retrieval ─────────────────────────────────────────────────────────────────────
  if (scored.length === 0) return abstain('below_threshold');

  const top = scored[0];
  if (top.score < manifest.retrieval.answerThreshold) return abstain('below_threshold');

  const second = scored.length > 1 ? scored[1] : null;
  if (second !== null && top.score - second.score < manifest.retrieval.ambiguityMargin) {
    return abstain('ambiguous_tie', {
      eligibility: new Map([
        [top.articleId, 'ambiguous' as const],
        [second.articleId, 'ambiguous' as const],
      ]),
    });
  }

  const article = manifest.articles.find((a) => a.id === top.articleId);
  if (!article) throw new RuntimeManifestError(`retrieved unknown ArticleId '${top.articleId}'`);
  const template = manifest.templates.find((t) => t.id === article.templateId);
  if (!template) {
    throw new RuntimeManifestError(
      `article '${article.id}' references unknown TemplateId '${article.templateId}'`
    );
  }

  const resolutions = resolveArticleFacts(article, template, resolver);
  const failure = firstFailure(resolutions);
  if (failure !== null) {
    // STRUCTURAL SAFETY: one unresolvable required fact makes the whole article unanswerable.
    // There is no partial render and no second-choice article — we abstain and log the gap.
    return abstain(gapReasonForFailure(failure), {
      selectedArticleId: article.id,
      factResolutions: resolutions,
      eligibility: new Map([[article.id, 'unresolvable_facts' as const]]),
    });
  }

  const segments = renderNodes(template.nodes, ctx(factsBySlot(resolutions)));
  const verdict = applyGuardrails(manifest.guardrails, {
    segments,
    articleTopic: article.topic,
    resolver,
  });
  if (verdict.fired) {
    return blocked(verdict, { selectedArticleId: article.id, factResolutions: resolutions });
  }

  return finish({
    outcome: 'respond',
    reasonCode: 'answered_from_article',
    segments,
    actions: [
      { kind: 'policy_answer', articleId: article.id, citations: citationsOf(segments) },
    ],
    selectedArticleId: article.id,
    factResolutions: [...resolutions, ...verdict.consulted],
    eligibility: new Map([[article.id, 'eligible' as const]]),
  });
}

/**
 * Product answers still go through the trusted renderer.
 *
 * Preferred path: the manifest ships a reviewed template for the topic (see
 * PRODUCT_TEMPLATE_TOPICS) whose product slots are bound to the selected product. Fallback
 * path: a code-owned node list built from approved copy plus product fields — still no
 * arbitrary strings, and each optional connector is skipped when its copy is absent.
 */
function renderProductAnswer(input: {
  manifest: BrainManifest;
  copyIndex: ReadonlyMap<CopyId, ApprovedCopy>;
  overrides: CopyOverrides;
  kind: 'recommendation' | 'alternative';
  /** The product being offered. */
  offered: ProductSnapshot;
  /** The out-of-stock product the shopper asked for, when offering an alternative. */
  requested: ProductSnapshot | null;
  ctx: (
    facts?: ReadonlyMap<TemplateSlot, FactSnapshot>,
    products?: ReadonlyMap<TemplateSlot, ProductSnapshot>
  ) => RenderContext;
}): RenderedSegment[] {
  const { manifest, copyIndex, overrides, kind, offered, requested, ctx } = input;

  const topics = PRODUCT_TEMPLATE_TOPICS[kind];
  const usable = [...manifest.templates]
    .sort((a, b) => compareIds(a.id, b.id))
    .filter((t) => t.factSlots.length === 0 && t.productSlots.length > 0);
  const template = topics.map((topic) => usable.find((t) => t.topic === topic)).find(Boolean);

  if (template) {
    return renderNodes(template.nodes, ctx(new Map(), bindProductSlots(template.productSlots, kind, offered, requested)));
  }

  // No reviewed template for this topic: assemble a code-owned node list instead. Still every
  // segment is approved copy or a pinned product field; optional connectives are simply
  // omitted when the registry does not have them.
  const intro = copyForRole(
    copyIndex,
    kind === 'recommendation' ? 'product.recommendation_intro' : 'product.alternative_intro',
    overrides
  );
  const nodes: RenderNode[] = [
    { kind: 'copy', copyId: intro.id },
    { kind: 'product', slot: SYNTHETIC_PRODUCT_SLOT, field: 'title' },
  ];
  const price = optionalCopyForRole(copyIndex, 'product.price_prefix', overrides);
  if (price) {
    nodes.push({ kind: 'copy', copyId: price.id });
    nodes.push({ kind: 'product', slot: SYNTHETIC_PRODUCT_SLOT, field: 'price' });
  }
  const stock = optionalCopyForRole(copyIndex, 'product.stock_prefix', overrides);
  if (stock) {
    nodes.push({ kind: 'copy', copyId: stock.id });
    nodes.push({ kind: 'product', slot: SYNTHETIC_PRODUCT_SLOT, field: 'stock' });
  }
  const end = optionalCopyForRole(copyIndex, 'product.sentence_end', overrides);
  if (end) nodes.push({ kind: 'copy', copyId: end.id });

  return renderNodes(nodes, ctx(new Map(), new Map([[SYNTHETIC_PRODUCT_SLOT, offered]])));
}

/**
 * An out-of-stock template typically names two products ("the X you asked for is gone, but the
 * Y is in stock"), so slots are bound by name first — any slot mentioning 'alt' gets the
 * offered substitute — and positionally otherwise (last slot = the substitute). A single-slot
 * template always shows the product being offered.
 */
function bindProductSlots(
  productSlots: readonly TemplateSlot[],
  kind: 'recommendation' | 'alternative',
  offered: ProductSnapshot,
  requested: ProductSnapshot | null
): ReadonlyMap<TemplateSlot, ProductSnapshot> {
  const bound = new Map<TemplateSlot, ProductSnapshot>();
  if (kind === 'recommendation' || requested === null || productSlots.length < 2) {
    for (const slot of productSlots) bound.set(slot, offered);
    return bound;
  }

  const namedAlt = productSlots.filter((slot) => /alt/i.test(String(slot)));
  const altSlots = new Set<TemplateSlot>(
    namedAlt.length > 0 ? namedAlt : [productSlots[productSlots.length - 1]]
  );
  for (const slot of productSlots) bound.set(slot, altSlots.has(slot) ? offered : requested);
  return bound;
}
