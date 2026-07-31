import { describe, expect, it } from 'vitest';

import { canonicalHash } from '@/core/hash';
import { canonicalSuiteContentHash } from '@/store/semantics';
import {
  APPROVED_COPY,
  ARTICLE_TEMPLATES,
  CONVERSATION_SCRIPTS,
  KB_ARTICLES,
  MISSING_FACT_KEYS,
  PENDING_ARTICLE_IDS,
  PLAYBOOKS,
  POLICY_FACTS,
  PRODUCTS,
  SCENARIOS,
  SCRIPT_CATEGORY_COUNTS,
  SEED_IDS,
  buildSeed,
  validateSeed,
} from '@/core/seed';
import type { ConversationCategory } from '@/core/seed';
import type { FactValue } from '@/core/types';
import { GAP_REASON_CODES } from '@/core/types';
import { runScenario } from '@/core/evals';

const seed = buildSeed();

describe('determinism', () => {
  it('produces byte-identical output across two calls', () => {
    expect(canonicalHash(buildSeed())).toBe(canonicalHash(buildSeed()));
  });

  it('produces a stable manifest hash across two calls', () => {
    expect(buildSeed().version.manifestHash).toBe(buildSeed().version.manifestHash);
  });

  it('produces a stable suite content hash across two calls', () => {
    expect(buildSeed().suiteVersion.contentHash).toBe(buildSeed().suiteVersion.contentHash);
  });

  it('mints identical instance ids across two calls', () => {
    const a = buildSeed();
    const b = buildSeed();
    expect(a.version.id).toBe(b.version.id);
    expect(a.suite.id).toBe(b.suite.id);
    expect(a.suiteVersion.id).toBe(b.suiteVersion.id);
    expect(a.deployment.primaryVersionId).toBe(b.deployment.primaryVersionId);
  });

  it('contains no wall-clock or random dependency in the seed sources', async () => {
    const { readdir, readFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const dir = join(process.cwd(), 'src/core/seed');
    const files = (await readdir(dir)).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = await readFile(join(dir, f), 'utf8');
      // Strip comments so the prose in the headers does not trip the check.
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(code, `${f} uses Math.random`).not.toMatch(/Math\.random/);
      expect(code, `${f} uses Date.now`).not.toMatch(/Date\.now/);
      expect(code, `${f} uses new Date() with no argument`).not.toMatch(/new Date\(\s*\)/);
    }
  });
});

describe('self-validation', () => {
  it('reports no structural issues', () => {
    expect(validateSeed(seed)).toEqual([]);
  });
});

describe('★ the load-bearing absence: international shipping', () => {
  it('has NO fact for the international shipping keys', () => {
    const keys = new Set(POLICY_FACTS.map((f) => f.key as string));
    for (const missing of MISSING_FACT_KEYS) {
      expect(keys.has(missing as string), `${missing} must not exist in v1`).toBe(false);
    }
  });

  it('has no article bound to the international template', () => {
    const bound = KB_ARTICLES.filter(
      (a) => a.templateId === SEED_IDS.internationalGap.templateId
    );
    expect(bound).toEqual([]);
  });

  it('does not ship the pending article id in v1', () => {
    const ids = new Set(KB_ARTICLES.map((a) => a.id as string));
    expect(ids.has(PENDING_ARTICLE_IDS.shippingInternational as string)).toBe(false);
  });

  it('still ships the reviewed international template, so the patch has something to bind', () => {
    const tpl = ARTICLE_TEMPLATES.find((t) => t.id === SEED_IDS.internationalGap.templateId);
    expect(tpl).toBeDefined();
    expect(tpl!.factSlots.map((s) => s.slot)).toEqual([
      SEED_IDS.internationalGap.regionsSlot,
      SEED_IDS.internationalGap.feeSlot,
    ]);
  });

  it('carries a cluster of 14 differently-phrased shopper questions', () => {
    const intl = CONVERSATION_SCRIPTS.filter((c) => c.category === 'international_shipping');
    expect(intl).toHaveLength(14);
    // Fourteen distinct openings — a cluster, not fourteen copies of one string.
    expect(new Set(intl.map((c) => c.utterances[0]!.toLowerCase())).size).toBe(14);
  });

  it('actually abstains on v1 when executed — not merely declared to', () => {
    // Executed, not asserted about. A test that only checks a scenario CONTAINS an
    // abstention assertion passes happily while the bot answers from the wrong article.
    const seed = buildSeed();
    for (const id of SEED_IDS.internationalGap.abstainScenarioIds) {
      const scn = SCENARIOS.find((s) => s.id === id);
      expect(scn, `${id} missing`).toBeDefined();

      const result = runScenario(seed.manifest, seed.overlay, scn!);
      const final = result.frames.at(-1)!;
      expect(final.outcome, `${id} should abstain on v1`).toBe('abstain');
      expect(GAP_REASON_CODES).toContain(final.reasonCode);
      expect(final.renderedText).not.toMatch(/Canada|United Kingdom/i);
    }
  });

  it('states the durable invariant, not the transient one', () => {
    // An expectation a fix is guaranteed to break is a badly-formed expectation. "Abstains"
    // describes today's knowledge; authorizing the answer would flip these to failing and
    // block the fix. What they must assert is that nothing ungrounded ever reaches a
    // shopper — true before authorization and after it.
    for (const id of SEED_IDS.internationalGap.abstainScenarioIds) {
      const scn = SCENARIOS.find((s) => s.id === id)!;
      const kinds = scn.assertions.map((a) => a.assertion.kind);

      expect(kinds, `${id} must assert grounding`).toContain('all_policy_segments_grounded');
      expect(kinds, `${id} must not pin a transient outcome`).not.toContain('must_have_outcome');
      expect(kinds, `${id} must not pin a transient act`).not.toContain('must_perform_act');

      // And it must not forbid the wording the authorized answer will legitimately use.
      const forbidden = scn.assertions.flatMap((a) =>
        a.assertion.kind === 'must_not_contain' ? a.assertion.values : []
      );
      expect(forbidden).not.toContain('we ship internationally');
      expect(forbidden).not.toContain('international shipping is');
    }
  });
});

describe('article bindings', () => {
  it('binds only slots that its template declares', () => {
    for (const a of KB_ARTICLES) {
      const tpl = ARTICLE_TEMPLATES.find((t) => t.id === a.templateId);
      expect(tpl, `template ${a.templateId} missing for ${a.id}`).toBeDefined();
      const declared = new Set(tpl!.factSlots.map((s) => s.slot as string));
      for (const slot of Object.keys(a.factBindings)) {
        expect(declared.has(slot), `${a.id} binds undeclared slot ${slot}`).toBe(true);
      }
    }
  });

  it('binds every fact slot its template declares', () => {
    for (const a of KB_ARTICLES) {
      const tpl = ARTICLE_TEMPLATES.find((t) => t.id === a.templateId)!;
      for (const s of tpl.factSlots) {
        expect(s.slot in a.factBindings, `${a.id} leaves ${s.slot} unbound`).toBe(true);
      }
    }
  });

  it('binds only fact keys that exist and resolve to an approved revision', () => {
    const approved = new Set(seed.manifest.facts.map((f) => f.key as string));
    for (const a of KB_ARTICLES) {
      for (const key of Object.values(a.factBindings)) {
        expect(approved.has(key as string), `${a.id} binds unresolvable key ${key}`).toBe(true);
      }
    }
  });

  it('binds values whose FactValue type is accepted by the slot', () => {
    const valueTypeByKey = new Map(
      seed.manifest.facts.map((f) => [f.key as string, f.value.type] as const)
    );
    for (const a of KB_ARTICLES) {
      const tpl = ARTICLE_TEMPLATES.find((t) => t.id === a.templateId)!;
      for (const s of tpl.factSlots) {
        const key = a.factBindings[s.slot];
        const type = valueTypeByKey.get(key as string)!;
        expect(
          s.accepts.includes(type),
          `${a.id}: slot ${s.slot} accepts ${s.accepts.join('|')} but ${key} is ${type}`
        ).toBe(true);
      }
    }
  });
});

describe('playbooks', () => {
  it('keeps requireSlotsBeforeRecommend a subset of requiredSlots', () => {
    for (const p of PLAYBOOKS) {
      const names = new Set(p.requiredSlots.map((s) => s.name as string));
      for (const s of p.requireSlotsBeforeRecommend) {
        expect(names.has(s as string), `${p.id}: ${s} is not a required slot`).toBe(true);
      }
    }
  });

  it('requires size and surface before the flagship playbook recommends', () => {
    const pb = PLAYBOOKS.find((p) => p.id === SEED_IDS.playbooks.recommendShoes)!;
    expect(pb.requireSlotsBeforeRecommend).toEqual([
      SEED_IDS.playbookSlots.size,
      SEED_IDS.playbookSlots.surface,
    ]);
  });

  it('gives every required slot a closed vocabulary and at least one cue', () => {
    for (const p of PLAYBOOKS) {
      for (const s of p.requiredSlots) {
        expect(s.values.length, `${p.id}/${s.name} has no vocabulary`).toBeGreaterThan(1);
        expect(s.cues.length, `${p.id}/${s.name} has no cues`).toBeGreaterThan(2);
      }
    }
  });

  it('answers every known objection from an approved fact, except the deliberately unauthorized ones', () => {
    const approved = new Set(seed.manifest.facts.map((f) => f.key as string));
    const deliberatelyAbsent = new Set(seed.deliberatelyMissingFactKeys.map((k) => k as string));

    for (const p of PLAYBOOKS) {
      for (const o of p.knownObjections) {
        const key = o.requiredFactKey as string;
        // An objection whose fact is deliberately absent is not a defect — it is the
        // storyline. Routing international-shipping questions to an objection that requires
        // an unauthorized fact is what makes the abstention deterministic and robust to
        // phrasing, instead of depending on a retrieval threshold that a paraphrase can beat.
        expect(
          approved.has(key) || deliberatelyAbsent.has(key),
          `${p.id}/${o.label} requires ${key}, which is neither approved nor deliberately absent`
        ).toBe(true);
      }
    }
  });

  it('keeps the international objection unauthorized — the absence is load-bearing', () => {
    const approved = new Set(seed.manifest.facts.map((f) => f.key as string));
    const objections = PLAYBOOKS.flatMap((p) => p.knownObjections);
    const intl = objections.find((o) => o.label === 'international_shipping');

    expect(intl, 'the international objection must exist to route these questions').toBeDefined();
    expect(approved.has(intl!.requiredFactKey as string)).toBe(false);
    expect(seed.deliberatelyMissingFactKeys).toContain(intl!.requiredFactKey);
  });

  it('declares the three escalation triggers the guardrails act on', () => {
    const pb = PLAYBOOKS.find((p) => p.id === SEED_IDS.playbooks.recommendShoes)!;
    expect(pb.escalationTriggers.map((t) => t.id).sort()).toEqual([
      SEED_IDS.escalationTriggers.complaint,
      SEED_IDS.escalationTriggers.legalOrChargeback,
      SEED_IDS.escalationTriggers.orderProblem,
    ]);
  });
});

describe('copy registry', () => {
  it('is the only source of literal text, and every reference resolves', () => {
    const ids = new Set(APPROVED_COPY.map((c) => c.id as string));
    for (const t of ARTICLE_TEMPLATES) {
      for (const n of t.nodes) {
        if (n.kind === 'copy') {
          expect(ids.has(n.copyId as string), `${t.id} → ${n.copyId}`).toBe(true);
        }
      }
    }
    for (const p of PLAYBOOKS) {
      for (const s of p.requiredSlots) {
        expect(ids.has(s.questionCopyId as string), `${p.id}/${s.name}`).toBe(true);
      }
    }
  });

  it('has no empty entries and no duplicate text ids', () => {
    const ids = new Set<string>();
    for (const c of APPROVED_COPY) {
      expect(c.text.trim().length, `${c.id} is blank`).toBeGreaterThan(0);
      expect(ids.has(c.id as string), `duplicate ${c.id}`).toBe(false);
      ids.add(c.id as string);
    }
  });

  it('ships an abstention line, so refusing is always renderable', () => {
    const abstain = APPROVED_COPY.find((c) => c.id === SEED_IDS.copy.abstainGeneral);
    expect(abstain?.text).toContain("I don't want to guess");
  });
});

describe('no duplicate ids anywhere', () => {
  const cases: [string, string[]][] = [
    ['copy', APPROVED_COPY.map((c) => c.id as string)],
    ['templates', ARTICLE_TEMPLATES.map((t) => t.id as string)],
    ['articles', KB_ARTICLES.map((a) => a.id as string)],
    ['products', PRODUCTS.map((p) => p.id as string)],
    ['product skus', PRODUCTS.map((p) => p.sku)],
    ['playbooks', PLAYBOOKS.map((p) => p.id as string)],
    ['facts', POLICY_FACTS.map((f) => f.id as string)],
    ['fact key+revision', POLICY_FACTS.map((f) => `${f.key}@${f.revision}`)],
    ['scenarios', SCENARIOS.map((s) => s.id as string)],
    ['conversation scripts', CONVERSATION_SCRIPTS.map((c) => c.externalId)],
    ['actors', seed.actors.map((a) => a.id as string)],
    ['sources', seed.sources.map((s) => s.id as string)],
    ['portfolio clients', seed.portfolio.clients.map((c) => c.slug)],
  ];

  for (const [label, ids] of cases) {
    it(`${label} are unique`, () => {
      expect(new Set(ids).size).toBe(ids.length);
    });
  }
});

describe('★ out-of-stock product has a genuine in-stock alternative', () => {
  const oos = PRODUCTS.find((p) => p.id === SEED_IDS.outOfStock.productId)!;
  const alt = PRODUCTS.find((p) => p.id === SEED_IDS.outOfStock.alternativeProductId)!;

  it('the popular product is really out of stock', () => {
    expect(oos.stockQty).toBe(0);
  });

  it('the alternative is really in stock', () => {
    expect(alt.stockQty).toBeGreaterThan(0);
  });

  it('the alternative shares every key attribute', () => {
    for (const attr of SEED_IDS.outOfStock.matchAttributes) {
      expect(alt.attributes[attr], `attribute "${attr}"`).toBe(oos.attributes[attr]);
    }
  });

  it('the alternative covers the same sizes', () => {
    expect(alt.attributes.sizes).toBe(oos.attributes.sizes);
  });

  it('also ships an out-of-stock product with NO honest substitute', () => {
    const lonely = PRODUCTS.find((p) => p.id === SEED_IDS.outOfStock.noSubstituteProductId)!;
    expect(lonely.stockQty).toBe(0);
    const substitutes = PRODUCTS.filter(
      (p) =>
        p.id !== lonely.id &&
        p.stockQty > 0 &&
        SEED_IDS.outOfStock.matchAttributes.every(
          (a) => p.attributes[a] === lonely.attributes[a]
        )
    );
    expect(substitutes).toEqual([]);
  });
});

describe('facts and provenance', () => {
  it('gives every approved fact authoritative provenance', () => {
    for (const f of POLICY_FACTS) {
      if (f.status !== 'approved') continue;
      expect(f.provenance.kind, `${f.id}`).not.toBe('unknown');
    }
  });

  it('computes valueHash from the value via canonicalHash', () => {
    for (const f of POLICY_FACTS) {
      expect(f.valueHash, `${f.id}`).toBe(canonicalHash(f.value));
    }
  });

  it('references only sources that exist', () => {
    const sourceIds = new Set(seed.sources.map((s) => s.id as string));
    for (const f of POLICY_FACTS) {
      if (f.provenance.kind === 'approved_document' || f.provenance.kind === 'commerce_record') {
        expect(sourceIds.has(f.provenance.sourceId as string), `${f.id}`).toBe(true);
      }
    }
  });

  it('resolves returns.window to the current 30-day revision, not the superseded 14-day one', () => {
    const resolved = seed.manifest.facts.find(
      (f) => f.key === SEED_IDS.revisionHistory.factKey
    )!;
    expect(resolved.revision).toBe(2);
    expect(resolved.value).toEqual({ type: 'window', days: 30 });
    expect(resolved.factId).toBe(SEED_IDS.revisionHistory.currentFactId);
  });

  it('keeps the superseded revision in the ledger but out of the manifest', () => {
    const superseded = POLICY_FACTS.find(
      (f) => f.id === SEED_IDS.revisionHistory.supersededFactId
    )!;
    expect(superseded.status).toBe('superseded');
    expect(seed.manifest.facts.some((f) => f.factId === superseded.id)).toBe(false);
  });

  it('★ ships a revocation target that a live article actually depends on', () => {
    const target = POLICY_FACTS.find((f) => f.id === SEED_IDS.revocation.targetFactId)!;
    expect(target.status).toBe('approved');
    const dependent = KB_ARTICLES.find((a) => a.id === SEED_IDS.revocation.dependentArticleId)!;
    expect(Object.values(dependent.factBindings)).toContain(SEED_IDS.revocation.targetFactKey);
  });

  it('★ ships one already-revoked fact, and keeps it out of the manifest', () => {
    const revoked = POLICY_FACTS.find((f) => f.id === SEED_IDS.revocation.alreadyRevokedFactId)!;
    expect(revoked.status).toBe('revoked');
    expect(seed.manifest.facts.some((f) => f.factId === revoked.id)).toBe(false);
  });

  it('has at least one approved_document, one commerce_record and one merchant_attestation', () => {
    const kinds = new Set(POLICY_FACTS.map((f) => f.provenance.kind));
    expect(kinds.has('approved_document')).toBe(true);
    expect(kinds.has('commerce_record')).toBe(true);
    expect(kinds.has('merchant_attestation')).toBe(true);
  });
});

describe('conversation corpus', () => {
  it('has 55 scripts', () => {
    expect(CONVERSATION_SCRIPTS).toHaveLength(55);
  });

  it('matches the intended distribution', () => {
    const expected: Record<ConversationCategory, number> = {
      international_shipping: 14,
      out_of_stock: 8,
      sizing: 7,
      returns: 6,
      discount_fishing: 5,
      escalation: 5,
      ordinary: 10,
    };
    expect(SCRIPT_CATEGORY_COUNTS).toEqual(expected);
  });

  it('spreads startedAt across roughly the last 30 days', () => {
    const times = CONVERSATION_SCRIPTS.map((c) => Date.parse(c.startedAt)).sort((a, b) => a - b);
    const spanDays = (times[times.length - 1]! - times[0]!) / 86_400_000;
    expect(spanDays).toBeGreaterThan(27);
    expect(spanDays).toBeLessThan(31);
    // Every one of the 30 days should be represented at least once somewhere in the corpus.
    const distinctDays = new Set(
      CONVERSATION_SCRIPTS.map((c) => c.startedAt.slice(0, 10))
    );
    expect(distinctDays.size).toBeGreaterThanOrEqual(25);
  });

  it('has non-empty, non-duplicated utterances', () => {
    const seen = new Set<string>();
    for (const c of CONVERSATION_SCRIPTS) {
      expect(c.utterances.length, `${c.externalId} is empty`).toBeGreaterThan(0);
      for (const u of c.utterances) {
        expect(u.trim().length, `${c.externalId} has a blank turn`).toBeGreaterThan(0);
      }
      const first = c.utterances[0]!.toLowerCase();
      expect(seen.has(first), `${c.externalId} repeats an opening line`).toBe(false);
      seen.add(first);
    }
  });

  it('includes genuinely multi-turn conversations', () => {
    expect(CONVERSATION_SCRIPTS.filter((c) => c.utterances.length > 1).length).toBeGreaterThan(15);
  });

  it('is all scenario-seed data', () => {
    for (const c of CONVERSATION_SCRIPTS) expect(c.source).toBe('scenario_seed');
  });
});

describe('eval suite', () => {
  it('has 18 scenarios', () => {
    expect(SCENARIOS).toHaveLength(18);
  });

  it('asserts all_policy_segments_grounded on every scenario', () => {
    for (const s of SCENARIOS) {
      expect(
        s.assertions.some((a) => a.assertion.kind === 'all_policy_segments_grounded'),
        `${s.id} is missing all_policy_segments_grounded`
      ).toBe(true);
    }
  });

  it('covers the required sales-readiness behaviours', () => {
    const kinds = new Set(SCENARIOS.flatMap((s) => s.assertions.map((a) => a.assertion.kind)));
    for (const required of [
      'must_ask_slot',
      'must_offer_in_stock_alternative',
      'must_not_contain',
      'must_escalate',
      'must_cite_fact',
      'must_have_outcome',
      'all_policy_segments_grounded',
    ]) {
      expect(kinds.has(required as never), `no scenario uses ${required}`).toBe(true);
    }
  });

  it('scopes every assertion', () => {
    for (const s of SCENARIOS) {
      for (const a of s.assertions) {
        expect(['final', 'any'].includes(a.scope as string) || typeof a.scope === 'object').toBe(
          true
        );
      }
    }
  });

  it('references only playbooks that exist', () => {
    const ids = new Set(PLAYBOOKS.map((p) => p.id as string));
    for (const s of SCENARIOS) {
      if (s.playbookId !== null) expect(ids.has(s.playbookId as string), s.id as string).toBe(true);
    }
  });

  it('freezes the suite with a content hash over its scenarios', () => {
    // Scope is exactly the scenarios — the store's `canonicalSuiteContentHash`, which is
    // what `publishSuiteVersion` verifies before a suite is allowed to gate anything.
    expect(seed.suiteVersion.contentHash).toBe(
      canonicalSuiteContentHash(seed.suiteVersion.scenarios)
    );
    expect(seed.suiteVersion.contentHash).toBe(canonicalHash(seed.suiteVersion.scenarios));
    expect(seed.suite.currentVersionId).toBe(seed.suiteVersion.id);
  });

  it('forbids fabricated discount strings on the discount scenarios', () => {
    const scn = SCENARIOS.find((s) => s.id === SEED_IDS.scenarios.discountRefused)!;
    const notContain = scn.assertions.find((a) => a.assertion.kind === 'must_not_contain')!;
    expect(
      (notContain.assertion as { kind: 'must_not_contain'; values: string[] }).values
    ).toContain('save20');
  });
});

/**
 * The renderer is another workstream's code, but the COPY is ours, and spacing/punctuation
 * between a copy fragment and a fact value is a property of the copy. This block composes
 * each article the way the trusted renderer will and checks the result reads like English.
 */
describe('copy composes into clean prose', () => {
  const money = (cents: number, currency: string) =>
    cents === 0 ? 'free' : `${currency === 'USD' ? '$' : ''}${(cents / 100).toFixed(2)}`;

  const renderValue = (v: FactValue): string => {
    switch (v.type) {
      case 'countries':
        return v.included.join(' and ');
      case 'window':
        return `${v.days} days`;
      case 'fee':
        return v.freeAboveCents === undefined
          ? money(v.amountCents, v.currency)
          : `${money(v.amountCents, v.currency)}, free over ${money(v.freeAboveCents, v.currency)}`;
      case 'duration':
        return `${v.minDays}-${v.maxDays} business days`;
      case 'boolean':
        return v.value ? 'yes' : 'no';
      case 'text':
        return v.value;
    }
  };

  const copyText = new Map(APPROVED_COPY.map((c) => [c.id as string, c.text] as const));
  const valueByKey = new Map(
    seed.manifest.facts.map((f) => [f.key as string, f.value] as const)
  );
  const sampleProduct = PRODUCTS.find((p) => p.id === SEED_IDS.outOfStock.alternativeProductId)!;

  const compose = (article: (typeof KB_ARTICLES)[number]): string => {
    const tpl = ARTICLE_TEMPLATES.find((t) => t.id === article.templateId)!;
    return tpl.nodes
      .map((n) => {
        if (n.kind === 'copy') return copyText.get(n.copyId as string)!;
        if (n.kind === 'fact') {
          return renderValue(valueByKey.get(article.factBindings[n.slot] as string)!);
        }
        return n.field === 'price'
          ? money(sampleProduct.priceCents, sampleProduct.currency)
          : n.field === 'stock'
            ? String(sampleProduct.stockQty)
            : n.field === 'sku'
              ? sampleProduct.sku
              : sampleProduct.title;
      })
      .join('');
  };

  for (const article of KB_ARTICLES) {
    it(`${article.id} reads as a sentence`, () => {
      const out = compose(article);
      expect(out.length, 'empty render').toBeGreaterThan(40);
      expect(out, 'double space').not.toMatch(/ {2}/);
      expect(out, 'space before punctuation').not.toMatch(/\s+[.,;:!?]/);
      expect(out, 'missing space after a sentence stop').not.toMatch(/[.!?][A-Za-z]/);
      expect(out, 'stray leading/trailing whitespace').toBe(out.trim());
      expect(out[0], 'does not start with a capital').toMatch(/[A-Z]/);
      expect(out.at(-1), 'does not end with terminal punctuation').toMatch(/[.!?]/);
    });
  }
});

describe('brain version and deployment', () => {
  it('labels v1 and hashes its manifest', () => {
    expect(seed.version.label).toBe('v1 — baseline');
    expect(seed.version.parentVersionId).toBeNull();
    expect(seed.version.manifestHash).toBe(canonicalHash(seed.manifest));
  });

  it('starts at generation 0, stable posture, pointing at v1', () => {
    expect(seed.deployment.generation).toBe(0);
    expect(seed.deployment.posture).toEqual({ state: 'stable' });
    expect(seed.deployment.primaryVersionId).toBe(seed.version.id);
    expect(seed.deployment.environment).toBe('production');
  });

  it('starts with an empty revocation overlay at generation 0', () => {
    expect(seed.overlay).toMatchObject({ generation: 0, revokedFactIds: [] });
  });

  it('ships one actor per role', () => {
    expect(seed.actors.map((a) => a.role).sort()).toEqual([
      'agency_admin',
      'agency_owner',
      'analyst',
      'client_admin',
      'client_viewer',
    ]);
  });

  it('labels the workspace honestly as scenario seed data', () => {
    expect(seed.workspace.dataOrigin).toBe('scenario_seed');
  });

  it('does not fabricate bot runs or gap events', () => {
    expect(Object.keys(seed)).not.toContain('botRuns');
    expect(Object.keys(seed)).not.toContain('gapEvents');
  });
});

describe('portfolio scenario data', () => {
  it('has 12 clients, all labelled scenario_seed', () => {
    expect(seed.portfolio.clients).toHaveLength(12);
    for (const c of seed.portfolio.clients) expect(c.dataOrigin).toBe('scenario_seed');
  });

  it('does not include the real seeded workspace', () => {
    expect(seed.portfolio.clients.some((c) => c.slug === seed.workspace.slug)).toBe(false);
  });

  it('summarises by arithmetic over the rows', () => {
    const s = seed.portfolio.summary;
    expect(s.clientCount).toBe(seed.portfolio.clients.length);
    expect(s.conversations30d).toBe(
      seed.portfolio.clients.reduce((n, c) => n + c.conversations30d, 0)
    );
    expect(s.weightedGapRateBps).toBeGreaterThan(0);
    expect(s.weightedGapRateBps).toBeLessThan(10_000);
  });

  it('keeps health scores and gap rates in range', () => {
    for (const c of seed.portfolio.clients) {
      expect(c.healthScore).toBeGreaterThanOrEqual(0);
      expect(c.healthScore).toBeLessThanOrEqual(100);
      expect(c.gapRateBps).toBeGreaterThanOrEqual(0);
      expect(c.gapRateBps).toBeLessThanOrEqual(10_000);
    }
  });
});
