/**
 * Patch drafting — THE PROVENANCE BOUNDARY.
 *
 * ── The rule this file exists to enforce ─────────────────────────────────────
 * A shopper conversation establishes DEMAND for an answer. It may NEVER establish the
 * answer. So a draft is seeded from exactly four things, and nothing else:
 *
 *   1. the cluster's topic/label            (what people keep asking about)
 *   2. the cluster's evidence               (quoted questions + which gaps they came from)
 *   3. which fact KEYS are required         (keys — never values)
 *   4. a code-owned reviewed ArticleTemplate (selected, never authored)
 *
 * The VALUES must arrive later, through `provideFact` in ./facts.ts, as structured
 * FactInputs carrying AuthoritativeProvenance from the merchant. Until then every
 * factInput is `{status:'unknown'}` and the bot keeps abstaining — `unknown` is a
 * first-class shippable outcome, not a failure state to be pressured out of the merchant.
 *
 * STRUCTURAL GUARANTEE: no function in this file accepts shopper text and returns a
 * FactValue. `draftPatchFromCluster` reads GapEvent.question ONLY into
 * `PatchEvidence.quotedQuestion`, which is evidence of demand and is never rendered.
 * The one type that could carry an answer — FactValue — is not imported here at all,
 * and it is not constructible from anything this module reads. That is the whole point:
 * the absence is by construction, not by validation.
 *
 * ── What IS derived from shopper text, and why that is safe ──────────────────
 * `proposedArticle.title` and `.keywords` come from the cluster's distinguishing terms.
 * Per the frozen contract, KbArticle.title/keywords are "retrieval + admin display only.
 * Never rendered to a shopper." They influence WHICH question reaches an article — not
 * WHAT that article says. What it says is a reviewed template's copy blocks plus resolved
 * fact snapshots, always.
 *
 * ── Template selection is explicit and inspectable ───────────────────────────
 * No model, no embedding, no heuristic hidden behind a score. `scoreTemplates` returns the
 * matched terms, the matched fact keys and the slot coverage that produced each number, so
 * the UI can show a merchant exactly why a template was proposed.
 */

import { canonicalHash } from '@/core/hash';
import type { IdFactory } from '@/core/ids';
import { factKey as makeFactKey, iso, patchId as makePatchId } from '@/core/ids';
import { foldToken, tokenize, tokenizeAll } from '@/core/runtime/tokenize';
import type {
  Actor,
  ArticleTemplate,
  BotId,
  ContentHash,
  FactInput,
  FactKey,
  GapCluster,
  GapEvent,
  Patch,
  PatchEvidence,
  TemplateId,
  TemplateSlot,
  VersionId,
} from '@/core/types';

// ═══════════════════════════ behaviour hash ═══════════════════════════

/**
 * Hash over BEHAVIOUR-AFFECTING FIELDS ONLY: the proposed article binding and the fact
 * inputs. Titles are in `proposedArticle` because they feed retrieval; `evidence`,
 * `status` and `revision` are deliberately excluded because they do not change what the
 * bot does.
 *
 * MUST agree byte-for-byte with `computeBehaviorHash` in src/store/semantics.ts, which is
 * what `planCreatePatch` / `planUpdatePatch` store. core/ does not import store/ (that
 * would invert the layering), so the two definitions are kept honest by
 * tests/core/patches/behavior-hash.test.ts, which asserts they agree.
 */
export function computePatchBehaviorHash(
  p: Pick<Patch, 'proposedArticle' | 'factInputs'>
): ContentHash {
  return canonicalHash({ proposedArticle: p.proposedArticle, factInputs: p.factInputs });
}

// ═══════════════════════════ template scoring ═══════════════════════════

/**
 * Weights are named constants rather than magic numbers so a merchant-facing "why this
 * template?" panel can quote them, and so changing ranking is a reviewable diff.
 */
export const TEMPLATE_MATCH_WEIGHTS = {
  /** A cluster term that appears in the template's topic. */
  topicTerm: 3,
  /** A cluster term that appears in the template's name. */
  nameTerm: 1,
  /** A suggested fact key whose leading segment is the template's topic. */
  factKeyTopic: 4,
  /** A suggested fact key that names one of the template's fact slots. */
  factKeySlot: 2,
  /** Scaled by the fraction of the template's fact slots the cluster can name a key for. */
  slotCoverage: 5,
} as const;

export interface TemplateScore {
  templateId: TemplateId;
  score: number;
  /** Cluster terms found in the template's topic. */
  matchedTopicTerms: string[];
  /** Cluster terms found in the template's name. */
  matchedNameTerms: string[];
  /** Suggested fact keys that name this template's topic or one of its slots. */
  matchedFactKeys: FactKey[];
  /** 0..1 — how many of the template's fact slots a suggested key could fill. */
  slotCoverage: number;
  /** Human-readable, one line per contribution. For the "why this template?" panel. */
  reasons: string[];
}

function foldedTokens(values: readonly string[]): string[] {
  const out: string[] = [];
  for (const v of values) for (const t of tokenizeAll(v)) out.push(foldToken(t));
  return out;
}

function foldedSet(values: readonly string[]): Set<string> {
  return new Set(foldedTokens(values));
}

/** Distinguishing terms of a cluster: its top terms plus the content words of its label. */
export function clusterTerms(cluster: GapCluster): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...cluster.topTerms, ...tokenize(cluster.label)]) {
    for (const t of tokenizeAll(raw)) {
      const folded = foldToken(t);
      if (seen.has(folded)) continue;
      seen.add(folded);
      out.push(folded);
    }
  }
  return out;
}

/** Dotted key -> folded token set: 'shipping.international.fee' -> {shipping, international, fee}. */
function keyTokens(key: FactKey): Set<string> {
  return foldedSet(String(key).split('.'));
}

/** A key names a slot when it contains every token of the slot's name. */
function keyNamesSlot(key: FactKey, slot: TemplateSlot): boolean {
  const tokens = keyTokens(key);
  const slotTokens = foldedTokens([String(slot)]);
  return slotTokens.length > 0 && slotTokens.every((t) => tokens.has(t));
}

export function scoreTemplate(cluster: GapCluster, template: ArticleTemplate): TemplateScore {
  const terms = clusterTerms(cluster);
  const topicTokens = foldedSet([template.topic]);
  const nameTokens = foldedSet([template.name]);
  const templateTopic = foldToken(String(template.topic).toLowerCase());

  const matchedTopicTerms: string[] = [];
  const matchedNameTerms: string[] = [];
  for (const term of terms) {
    if (topicTokens.has(term)) matchedTopicTerms.push(term);
    else if (nameTokens.has(term)) matchedNameTerms.push(term);
  }

  const matchedFactKeys: FactKey[] = [];
  let factKeyScore = 0;
  for (const key of cluster.suggestedFactKeys) {
    const tokens = keyTokens(key);
    let matched = false;
    if (tokens.has(templateTopic)) {
      factKeyScore += TEMPLATE_MATCH_WEIGHTS.factKeyTopic;
      matched = true;
    }
    if (template.factSlots.some(({ slot }) => keyNamesSlot(key, slot))) {
      factKeyScore += TEMPLATE_MATCH_WEIGHTS.factKeySlot;
      matched = true;
    }
    if (matched) matchedFactKeys.push(key);
  }

  const filledSlots = template.factSlots.filter(({ slot }) =>
    cluster.suggestedFactKeys.some((key) => keyNamesSlot(key, slot))
  );
  // A template with no fact slots cannot be "covered" — and a cluster that needs facts is
  // badly served by one, so it scores 0 here rather than a vacuous 1.
  const slotCoverage =
    template.factSlots.length === 0 ? 0 : filledSlots.length / template.factSlots.length;

  const topicScore = matchedTopicTerms.length * TEMPLATE_MATCH_WEIGHTS.topicTerm;
  const nameScore = matchedNameTerms.length * TEMPLATE_MATCH_WEIGHTS.nameTerm;
  const coverageScore = slotCoverage * TEMPLATE_MATCH_WEIGHTS.slotCoverage;
  const score = topicScore + nameScore + factKeyScore + coverageScore;

  const reasons: string[] = [];
  if (matchedTopicTerms.length > 0) {
    reasons.push(
      `+${topicScore} topic '${template.topic}' matches cluster term(s): ${matchedTopicTerms.join(', ')}`
    );
  }
  if (matchedNameTerms.length > 0) {
    reasons.push(`+${nameScore} name matches cluster term(s): ${matchedNameTerms.join(', ')}`);
  }
  if (factKeyScore > 0) {
    reasons.push(`+${factKeyScore} suggested fact key(s): ${matchedFactKeys.join(', ')}`);
  }
  if (coverageScore > 0) {
    reasons.push(
      `+${round2(coverageScore)} slot coverage ${filledSlots.length}/${template.factSlots.length}`
    );
  }
  if (reasons.length === 0) reasons.push('no overlap with this cluster');

  return {
    templateId: template.id,
    score: round2(score),
    matchedTopicTerms,
    matchedNameTerms,
    matchedFactKeys,
    slotCoverage: round2(slotCoverage),
    reasons,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Descending by score, then ascending by templateId — total order, no ties left to chance. */
export function scoreTemplates(
  cluster: GapCluster,
  templates: readonly ArticleTemplate[]
): TemplateScore[] {
  return templates
    .map((t) => scoreTemplate(cluster, t))
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.templateId < b.templateId ? -1 : a.templateId > b.templateId ? 1 : 0)
    );
}

/** Best reviewed template for a cluster, or null when nothing overlaps at all. */
export function chooseTemplate(
  cluster: GapCluster,
  templates: readonly ArticleTemplate[]
): { template: ArticleTemplate; score: TemplateScore } | null {
  const ranked = scoreTemplates(cluster, templates);
  const best = ranked[0];
  if (!best || best.score <= 0) return null;
  const template = templates.find((t) => t.id === best.templateId);
  return template ? { template, score: best } : null;
}

// ═══════════════════════════ binding ═══════════════════════════

/**
 * Maps each of the template's fact slots to a suggested FactKey.
 *
 * Keys only. The cluster suggests which keys are missing; where it suggests nothing for a
 * slot we synthesise `<template topic>.<slot>` — still a key derived from code-owned
 * template metadata, never from a shopper message, and still with no value attached.
 * Every slot must be bound or the article is unrenderable ('missing') at runtime.
 */
export function bindFactSlots(
  cluster: GapCluster,
  template: ArticleTemplate
): Record<TemplateSlot, FactKey> {
  const slots = [...template.factSlots].map(({ slot }) => slot).sort(compareStr);
  const available = dedupe(cluster.suggestedFactKeys);
  const used = new Set<FactKey>();
  const bindings = {} as Record<TemplateSlot, FactKey>;
  for (const slot of slots) {
    const match = available.find((key) => !used.has(key) && keyNamesSlot(key, slot));
    if (match) {
      used.add(match);
      bindings[slot] = match;
    } else {
      bindings[slot] = makeFactKey(`${template.topic}.${String(slot)}`);
    }
  }
  return bindings;
}

/** Required fact keys of a binding, deduped and sorted — derived, never separately declared. */
export function requiredFactKeys(bindings: Record<TemplateSlot, FactKey>): FactKey[] {
  return dedupe(Object.values(bindings)).sort(compareStr);
}

function dedupe<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function compareStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ═══════════════════════════ drafting ═══════════════════════════

/**
 * The fields a Patch needs that a GapCluster cannot possibly know: which bot, which base
 * version the patch is written against, the generation observed when drafting (so a
 * concurrent promotion invalidates it), and who is drafting.
 */
export interface PatchTarget {
  botId: BotId;
  baseVersionId: VersionId;
  observedGeneration: number;
  actor: Actor;
}

/**
 * Seeds a patch from a cluster. DELIBERATELY EMPTY OF VALUES.
 *
 * @throws when no reviewed template overlaps the cluster at all — proposing an unrelated
 *         template would be worse than proposing nothing, and the UI should say so.
 */
export function draftPatchFromCluster(
  cluster: GapCluster,
  gaps: readonly GapEvent[],
  templates: readonly ArticleTemplate[],
  target: PatchTarget,
  clock: () => number,
  ids: IdFactory
): Patch {
  const chosen = chooseTemplate(cluster, templates);
  if (!chosen) {
    throw new Error(
      `draftPatchFromCluster: no reviewed template matches cluster ${cluster.id} ` +
        `(terms: ${cluster.topTerms.join(', ') || 'none'})`
    );
  }
  const { template } = chosen;
  const factBindings = bindFactSlots(cluster, template);

  // ── the provenance-critical line ──────────────────────────────────────────
  // Every required key becomes an UNKNOWN input. There is no branch, no option and no
  // parameter that could seed a value here: the merchant supplies values later via
  // provideFact(), or the key stays unknown and a PolicyTask is opened.
  const factInputs: FactInput[] = requiredFactKeys(factBindings).map((key) => ({
    status: 'unknown',
    key,
    policyTaskId: null,
  }));

  const proposedArticle: Patch['proposedArticle'] = {
    // Retrieval + admin display only — never shopper-visible. See the header note.
    title: `${template.name} — ${cluster.label}`,
    topic: template.topic,
    keywords: clusterTerms(cluster),
    templateId: template.id,
    factBindings,
  };

  return {
    id: makePatchId(ids.next('pat')),
    workspaceId: cluster.workspaceId,
    botId: target.botId,
    clusterId: cluster.id,
    baseVersionId: target.baseVersionId,
    observedGeneration: target.observedGeneration,
    candidateVersionId: null,
    status: 'awaiting_facts',
    revision: 1,
    proposedArticle,
    factInputs,
    evidence: collectEvidence(cluster, gaps),
    behaviorHash: computePatchBehaviorHash({ proposedArticle, factInputs }),
    approvedEvalRunId: null,
    createdAt: iso(new Date(clock()).toISOString()),
    createdBy: target.actor.id,
  };
}

/**
 * Evidence of DEMAND: the questions the bot could not answer, quoted verbatim with the gap
 * and conversation they came from so a merchant can audit them. This is the ONLY place
 * shopper text enters a patch, and it is never rendered to a shopper and never parsed for
 * an answer. Ordered by (createdAt, id) to match the store's list ordering.
 */
export function collectEvidence(
  cluster: GapCluster,
  gaps: readonly GapEvent[]
): PatchEvidence[] {
  const members = new Set<string>(cluster.memberGapIds);
  return gaps
    .filter((g) => members.has(g.id))
    .slice()
    .sort((a, b) => compareStr(a.createdAt, b.createdAt) || compareStr(a.id, b.id))
    .map((g) => ({
      gapEventId: g.id,
      conversationId: g.conversationId,
      quotedQuestion: g.question,
    }));
}
