/**
 * buildSeed() — the whole Northwind Supply corpus, assembled.
 *
 * DETERMINISM CONTRACT: two calls to buildSeed() produce byte-identical output, on any
 * machine, in any order, forever. Nothing here reads Date.now(), Math.random(), the
 * filesystem, the environment, or module-level mutable state. Instance ids come from
 * `deterministicIdFactory()` seeded with the fixed clock in clock.ts; content ids
 * (copy, templates, articles, facts, products, playbooks, scenarios) are stable literals,
 * because the demo UI, the patch flow and SEED_IDS all reference them by name and an
 * order-dependent id would make a harmless reordering into a breaking change.
 *
 * WHAT THIS FILE DOES NOT DO: it does not create BotRuns or GapEvents. A gap is a decision
 * the runtime makes; fabricating one here would reverse the evidence direction the whole
 * architecture depends on. The bootstrap step replays CONVERSATION_SCRIPTS through the
 * deterministic runtime and whatever gaps fall out are the real ones.
 */

import { canonicalHash } from '@/core/hash';
import { ENGINE } from '@/core/engine-version';
import { deterministicIdFactory, suiteId, suiteVersionId, versionId } from '@/core/ids';
import type {
  Actor,
  ArticleTemplate,
  ApprovedCopy,
  Bot,
  BrainManifest,
  BrainVersion,
  ContentHash,
  Deployment,
  EvalSuite,
  EvalSuiteVersion,
  FactKey,
  FactSnapshot,
  Guardrail,
  Iso8601,
  KbArticle,
  Playbook,
  PolicyFact,
  ProductSnapshot,
  ProvenanceSource,
  RetrievalConfig,
  RevocationOverlay,
  Scenario,
  Workspace,
} from '@/core/types';

import { ARTICLE_IDS, KB_ARTICLES, PENDING_ARTICLE_IDS } from './articles';
import { SEED_NOW, SEED_NOW_MS, at } from './clock';
import { APPROVED_COPY, COPY_IDS } from './copy';
import {
  CONVERSATION_SCRIPTS,
  SCRIPT_CATEGORY_COUNTS,
  type ConversationScript,
} from './conversations';
import {
  FACT_IDS,
  FACT_KEYS,
  MISSING_FACT_KEYS,
  POLICY_FACTS,
  PROVENANCE_SOURCES,
  SOURCE_IDS,
} from './facts';
import { GUARDRAILS } from './guardrails';
import { ACTORS, ACTOR_IDS, BOT, WORKSPACE, WORKSPACE_ID } from './identity';
import { OUT_OF_STOCK_DEMO, PRODUCTS, PRODUCT_IDS, SUBSTITUTE_MATCH_ATTRIBUTES } from './products';
import { ESCALATION_TRIGGER_IDS, PLAYBOOKS, PLAYBOOK_IDS, SLOT_NAMES } from './playbooks';
import { PORTFOLIO_CLIENTS, PORTFOLIO_SUMMARY, type PortfolioClient } from './portfolio';
import { SCENARIOS, SCENARIO_IDS, buildSuiteVersion } from './scenarios';
import { TEMPLATE_IDS, ARTICLE_TEMPLATES, SLOTS } from './templates';

export * from './clock';
export * from './copy';
export * from './templates';
export * from './facts';
export * from './products';
export * from './playbooks';
export * from './articles';
export * from './guardrails';
export * from './conversations';
export * from './scenarios';
export * from './portfolio';
export * from './identity';

// ═══════════════════════════ retrieval tuning ═══════════════════════════

/**
 * BM25 parameters plus the two thresholds that decide "answer" vs "abstain".
 *
 * CALIBRATED, and the numbers were verified by replaying the whole corpus through the real
 * runtime (see src/core/bootstrap/calibrate.ts), not by reasoning about them:
 *
 *  - `answerThreshold: 3.2` — every question the corpus expects an answer to scores 3.6+ once
 *    the article keywords are discriminative, and the highest score any question the corpus
 *    expects an abstention from reaches is 3.0. The gap is real, not a hairline.
 *  - `ambiguityMargin: 0.8` — the smallest winning margin among the answered questions is 1.1
 *    (art.returns_window over art.exchange_process). Anything tighter than 0.8 was a genuine
 *    coin-flip between two articles and is better abstained.
 *  - `k1`/`b` are stock Okapi values. They were left alone on purpose: retuning them is a
 *    global change to every score at once, and every ranking problem this corpus actually had
 *    turned out to be a keyword problem — an article claiming a token it could not answer for.
 *
 * ★ IMPORTANT: the international-shipping abstention does NOT rest on these numbers. It is
 *   decided before retrieval runs, by INTERNATIONAL_SHIPPING_OBJECTION in playbooks.ts.
 *   Threshold tuning alone could never be robust there — "ship to germany" shares almost every
 *   content word with the domestic rate card.
 */
export const RETRIEVAL: RetrievalConfig = {
  answerThreshold: 3.2,
  ambiguityMargin: 0.8,
  k1: 1.2,
  b: 0.75,
};

// ═══════════════════════════ fact resolution ═══════════════════════════

/**
 * The frozen resolution rule from types.ts, applied at seed-compile time: among 'approved'
 * facts for a key whose [effectiveFrom, effectiveTo) contains `at`, the highest revision wins.
 */
export function resolveApprovedSnapshots(facts: PolicyFact[], atIso: Iso8601): FactSnapshot[] {
  const atMs = Date.parse(atIso);
  const winners = new Map<string, Extract<PolicyFact, { status: 'approved' | 'superseded' }>>();

  for (const f of facts) {
    if (f.status !== 'approved') continue;
    const from = Date.parse(f.effectiveFrom);
    const to = f.effectiveTo === null ? Number.POSITIVE_INFINITY : Date.parse(f.effectiveTo);
    if (!(from <= atMs && atMs < to)) continue;

    const current = winners.get(f.key as string);
    if (!current || f.revision > current.revision) winners.set(f.key as string, f);
  }

  return Array.from(winners.values())
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((f) => ({
      factId: f.id,
      key: f.key,
      revision: f.revision,
      value: f.value,
      valueHash: f.valueHash,
      provenance: f.provenance,
    }));
}

// ═══════════════════════════ SEED_IDS ═══════════════════════════

/**
 * The stable id registry. Anything outside src/core/seed that needs to point at a specific
 * piece of the corpus points here, so a rename is a compile error rather than a silent
 * mismatch in three files.
 */
export const SEED_IDS = {
  workspaceId: WORKSPACE_ID,
  botId: BOT.id,
  actors: ACTOR_IDS,
  copy: COPY_IDS,
  templates: TEMPLATE_IDS,
  slots: SLOTS,
  articles: ARTICLE_IDS,
  facts: FACT_IDS,
  factKeys: FACT_KEYS,
  sources: SOURCE_IDS,
  products: PRODUCT_IDS,
  playbooks: PLAYBOOK_IDS,
  playbookSlots: SLOT_NAMES,
  escalationTriggers: ESCALATION_TRIGGER_IDS,
  scenarios: SCENARIO_IDS,

  /**
   * ★ THE CENTRAL STORYLINE.
   * Fourteen shoppers asked about international shipping in the last 30 days. No approved
   * fact exists for either of these keys, so the bot abstains — correctly. The patch flow
   * binds `internationalTemplateId` to facts under these keys and mints `pendingArticleId`.
   */
  internationalGap: {
    expectedFactKeys: MISSING_FACT_KEYS,
    templateId: TEMPLATE_IDS.shippingInternational,
    pendingArticleId: PENDING_ARTICLE_IDS.shippingInternational,
    regionsSlot: SLOTS.regions,
    feeSlot: SLOTS.fee,
    scriptCount: SCRIPT_CATEGORY_COUNTS.international_shipping,
    abstainScenarioIds: [
      SCENARIO_IDS.internationalCanadaAbstains,
      SCENARIO_IDS.internationalUkAbstains,
    ],
  },

  /** ★ Drives the "offer an in-stock alternative" selling behaviour. */
  outOfStock: {
    productId: OUT_OF_STOCK_DEMO.outOfStockProductId,
    alternativeProductId: OUT_OF_STOCK_DEMO.alternativeProductId,
    matchAttributes: SUBSTITUTE_MATCH_ATTRIBUTES,
    /** Also out of stock, but with no honest substitute — the bot must decline to swap. */
    noSubstituteProductId: PRODUCT_IDS.summit45,
  },

  /** ★ Drives the revocation demo. */
  revocation: {
    /** Approved and live in v1; art.shipping_expedited depends on it. Revoke this. */
    targetFactId: FACT_IDS.shippingExpeditedFeeR1,
    targetFactKey: FACT_KEYS.shippingExpeditedFee,
    dependentArticleId: ARTICLE_IDS.shippingExpedited,
    /** Already revoked in the ledger — an over-promise withdrawn after a carrier change. */
    alreadyRevokedFactId: FACT_IDS.deliveryGuaranteeR1,
  },

  /** ★ Drives the fact-revision / history view. */
  revisionHistory: {
    factKey: FACT_KEYS.returnsWindow,
    supersededFactId: FACT_IDS.returnsWindowR1,
    currentFactId: FACT_IDS.returnsWindowR2,
  },
} as const;

// ═══════════════════════════ the seed ═══════════════════════════

export interface Seed {
  generatedAt: Iso8601;

  workspace: Workspace;
  bot: Bot;
  actors: Actor[];

  sources: ProvenanceSource[];
  facts: PolicyFact[];
  products: ProductSnapshot[];
  copy: ApprovedCopy[];
  templates: ArticleTemplate[];
  articles: KbArticle[];
  playbooks: Playbook[];
  guardrails: Guardrail[];

  manifest: BrainManifest;
  version: BrainVersion;
  deployment: Deployment;
  overlay: RevocationOverlay;

  /** Raw corpus. NOT Conversations — the bootstrap owns assignedVersionId and sequencing. */
  conversationScripts: ConversationScript[];

  suite: EvalSuite;
  suiteVersion: EvalSuiteVersion;
  scenarios: Scenario[];

  /** Scenario data for the agency view. Never presented as observed results. */
  portfolio: { clients: PortfolioClient[]; summary: typeof PORTFOLIO_SUMMARY };

  /** ★ Asserted absent. Kept on the seed so the UI can explain the gap without guessing. */
  deliberatelyMissingFactKeys: FactKey[];
}

export function buildSeed(): Seed {
  // Fixed clock → the ids below depend only on call order, never on wall time.
  const ids = deterministicIdFactory(SEED_NOW_MS);

  const v1Id = versionId(ids.next('ver'));
  const suiteIdV = suiteId(ids.next('suite'));
  const suiteVersionIdV = suiteVersionId(ids.next('sver'));

  const factSnapshots = resolveApprovedSnapshots(POLICY_FACTS, SEED_NOW);

  const manifest: BrainManifest = {
    templates: ARTICLE_TEMPLATES,
    copy: APPROVED_COPY,
    articles: KB_ARTICLES,
    facts: factSnapshots,
    products: PRODUCTS,
    playbooks: PLAYBOOKS,
    guardrails: GUARDRAILS,
    retrieval: RETRIEVAL,
    engine: ENGINE,
  };

  const version: BrainVersion = {
    id: v1Id,
    workspaceId: WORKSPACE_ID,
    botId: BOT.id,
    parentVersionId: null,
    label: 'v1 — baseline',
    manifest,
    manifestHash: canonicalHash(manifest),
    compiledFromPatch: null,
    note:
      'Compiled from the approved returns policy v4.2, the 2026 domestic rate card, the ' +
      'warranty terms, the fulfilment export, and two merchant attestations (sizing, pricing). ' +
      'International shipping is deliberately unanswered: no fact exists for it.',
    createdAt: at(40, 9, 0),
    createdBy: ACTOR_IDS.agencyAdmin,
  };

  const deployment: Deployment = {
    workspaceId: WORKSPACE_ID,
    botId: BOT.id,
    environment: 'production',
    primaryVersionId: v1Id,
    posture: { state: 'stable' },
    generation: 0,
    updatedAt: at(40, 9, 5),
    updatedBy: ACTOR_IDS.agencyAdmin,
  };

  const overlay: RevocationOverlay = {
    generation: 0,
    revokedFactIds: [],
    updatedAt: at(40, 9, 5),
  };

  const suiteVersion = buildSuiteVersion({
    id: suiteVersionIdV,
    suiteId: suiteIdV,
    workspaceId: WORKSPACE_ID,
    revision: 1,
    createdAt: at(40, 9, 10),
    scenarios: SCENARIOS,
  });

  const suite: EvalSuite = {
    id: suiteIdV,
    workspaceId: WORKSPACE_ID,
    botId: BOT.id,
    name: 'Northwind sales-readiness suite',
    currentVersionId: suiteVersionIdV,
  };

  return {
    generatedAt: SEED_NOW,

    workspace: WORKSPACE,
    bot: BOT,
    actors: ACTORS,

    sources: PROVENANCE_SOURCES,
    facts: POLICY_FACTS,
    products: PRODUCTS,
    copy: APPROVED_COPY,
    templates: ARTICLE_TEMPLATES,
    articles: KB_ARTICLES,
    playbooks: PLAYBOOKS,
    guardrails: GUARDRAILS,

    manifest,
    version,
    deployment,
    overlay,

    conversationScripts: CONVERSATION_SCRIPTS,

    suite,
    suiteVersion,
    scenarios: SCENARIOS,

    portfolio: { clients: PORTFOLIO_CLIENTS, summary: PORTFOLIO_SUMMARY },

    deliberatelyMissingFactKeys: MISSING_FACT_KEYS,
  };
}

/** Convenience for tests and for the demo store's `seedManifestHash()`. */
export function seedManifestHash(): ContentHash {
  return buildSeed().version.manifestHash;
}

/** Hash of the entire seed — the determinism test compares two of these. */
export function seedContentHash(): ContentHash {
  return canonicalHash(buildSeed());
}

// ═══════════════════════════ self-validation ═══════════════════════════

export interface SeedIssue {
  severity: 'error';
  where: string;
  message: string;
}

/**
 * Structural checks that would otherwise only fail at runtime, in front of a shopper.
 * The test suite asserts this returns []. It is exported because the demo store runs it
 * on reset, so a bad hand-edit to the corpus is caught at load rather than at render.
 */
export function validateSeed(seed: Seed = buildSeed()): SeedIssue[] {
  const issues: SeedIssue[] = [];
  const err = (where: string, message: string) =>
    issues.push({ severity: 'error', where, message });

  const copyIds = new Set(seed.copy.map((c) => c.id as string));
  const templateById = new Map(seed.templates.map((t) => [t.id as string, t]));
  const factKeysPresent = new Set(seed.facts.map((f) => f.key as string));
  const approvedKeys = new Set(seed.manifest.facts.map((f) => f.key as string));
  const deliberatelyMissing = new Set(seed.deliberatelyMissingFactKeys.map((k) => k as string));

  // ── copy references ──
  for (const t of seed.templates) {
    for (const n of t.nodes) {
      if (n.kind === 'copy' && !copyIds.has(n.copyId as string)) {
        err(`template:${t.id}`, `references unknown copyId ${n.copyId}`);
      }
    }
    const declared = new Set([...t.factSlots.map((s) => s.slot as string), ...t.productSlots.map(String)]);
    for (const n of t.nodes) {
      if (n.kind !== 'copy' && !declared.has(n.slot as string)) {
        err(`template:${t.id}`, `node uses undeclared slot ${n.slot}`);
      }
    }
  }
  for (const p of seed.playbooks) {
    for (const s of p.requiredSlots) {
      if (!copyIds.has(s.questionCopyId as string)) {
        err(`playbook:${p.id}`, `slot ${s.name} references unknown copyId ${s.questionCopyId}`);
      }
    }
  }

  // ── article bindings ──
  for (const a of seed.articles) {
    const t = templateById.get(a.templateId as string);
    if (!t) {
      err(`article:${a.id}`, `references unknown templateId ${a.templateId}`);
      continue;
    }
    const factSlotNames = new Set(t.factSlots.map((s) => s.slot as string));
    for (const [slot, key] of Object.entries(a.factBindings)) {
      if (!factSlotNames.has(slot)) {
        err(`article:${a.id}`, `binds slot "${slot}" which template ${t.id} does not declare`);
      }
      if (!factKeysPresent.has(key as string)) {
        err(`article:${a.id}`, `binds unknown fact key "${key}"`);
      }
      if (!approvedKeys.has(key as string)) {
        err(`article:${a.id}`, `binds fact key "${key}" with no approved, effective revision`);
      }
    }
    for (const slot of factSlotNames) {
      if (!(slot in a.factBindings)) {
        err(`article:${a.id}`, `leaves fact slot "${slot}" unbound`);
      }
    }
    // ★ Retrieval branch (e) renders a retrieved article's template with an EMPTY product map:
    //   it is the POLICY path and has no product in hand. So an article bound to a template
    //   with product slots is a guaranteed RuntimeManifestError the first time it is retrieved.
    //   Product templates are reached by topic from the CATALOG branch instead.
    if (t.productSlots.length > 0) {
      err(
        `article:${a.id}`,
        `binds template ${t.id}, which declares product slots — a retrieved article is rendered ` +
          `without any product, so this would throw at render time in front of a shopper`
      );
    }
  }

  // ── playbook slot subset rule ──
  for (const p of seed.playbooks) {
    const names = new Set(p.requiredSlots.map((s) => s.name as string));
    for (const s of p.requireSlotsBeforeRecommend) {
      if (!names.has(s as string)) {
        err(`playbook:${p.id}`, `requireSlotsBeforeRecommend contains "${s}", not a required slot`);
      }
    }
    for (const o of p.knownObjections) {
      // ★ An objection whose only authorized answer does not exist yet is a FIRST-CLASS state,
      //   not a defect — it is how the corpus expresses "our shoppers ask this and we have
      //   never written the answer down", and it is what makes the bot abstain deterministically
      //   instead of letting BM25 hand the shopper a confidently-cited wrong article. It is only
      //   legal when the key is declared in `deliberatelyMissingFactKeys`, so it can never be a
      //   silent typo.
      if (
        !approvedKeys.has(o.requiredFactKey as string) &&
        !deliberatelyMissing.has(o.requiredFactKey as string)
      ) {
        err(
          `playbook:${p.id}`,
          `objection "${o.label}" requires fact key "${o.requiredFactKey}" with no approved ` +
            `revision, and it is not declared in deliberatelyMissingFactKeys`
        );
      }
    }
  }

  // ── guardrail references ──
  const triggerIds = new Set(
    seed.playbooks.flatMap((p) => p.escalationTriggers.map((t) => t.id))
  );
  for (const g of seed.guardrails) {
    if (g.kind === 'escalate_on_trigger' && !triggerIds.has(g.triggerId)) {
      err('guardrails', `escalate_on_trigger references unknown triggerId "${g.triggerId}"`);
    }
    if (g.kind === 'forbid_discount_authority' && !approvedKeys.has(g.authorizedByFactKey as string)) {
      err('guardrails', `forbid_discount_authority authorized by unapproved key "${g.authorizedByFactKey}"`);
    }
  }

  // ── ★ the load-bearing absence ──
  for (const key of seed.deliberatelyMissingFactKeys) {
    if (factKeysPresent.has(key as string)) {
      err(
        'facts',
        `"${key}" must NOT exist in v1 — the international-shipping gap is the demo's central storyline`
      );
    }
  }

  // ── out-of-stock pairing ──
  const oos = seed.products.find((p) => p.id === SEED_IDS.outOfStock.productId);
  const alt = seed.products.find((p) => p.id === SEED_IDS.outOfStock.alternativeProductId);
  if (!oos) err('products', 'out-of-stock demo product is missing');
  if (!alt) err('products', 'alternative demo product is missing');
  if (oos && alt) {
    if (oos.stockQty !== 0) err('products', `${oos.sku} must have stockQty 0`);
    if (alt.stockQty <= 0) err('products', `${alt.sku} must be genuinely in stock`);
    for (const attr of SEED_IDS.outOfStock.matchAttributes) {
      if (oos.attributes[attr] !== alt.attributes[attr]) {
        err('products', `${alt.sku} is not an honest substitute: "${attr}" differs from ${oos.sku}`);
      }
    }
  }

  // ── duplicate ids ──
  const dupCheck = <T>(label: string, xs: T[], key: (x: T) => string) => {
    const seen = new Set<string>();
    for (const x of xs) {
      const k = key(x);
      if (seen.has(k)) err(label, `duplicate id "${k}"`);
      seen.add(k);
    }
  };
  dupCheck('copy', seed.copy, (c) => c.id as string);
  dupCheck('templates', seed.templates, (t) => t.id as string);
  dupCheck('articles', seed.articles, (a) => a.id as string);
  dupCheck('products', seed.products, (p) => p.id as string);
  dupCheck('playbooks', seed.playbooks, (p) => p.id as string);
  dupCheck('sources', seed.sources, (s) => s.id as string);
  dupCheck('actors', seed.actors, (a) => a.id as string);
  dupCheck('facts', seed.facts, (f) => f.id as string);
  dupCheck('facts:key+revision', seed.facts, (f) => `${f.key}@${f.revision}`);
  dupCheck('scenarios', seed.scenarios, (s) => s.id as string);
  dupCheck('conversationScripts', seed.conversationScripts, (c) => c.externalId);
  dupCheck('portfolio', seed.portfolio.clients, (c) => c.slug);

  return issues;
}
