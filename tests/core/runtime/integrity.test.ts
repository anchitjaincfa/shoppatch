/**
 * The manifest boundary.
 *
 * The trusted renderer is only as good as its preconditions. These tests attack the boundary:
 * a claim laundered by an unrelated citation, a template that renders a fact slot nobody
 * declared, a policy template with no facts at all, a binding of the wrong type, and manifests
 * malformed badly enough that the honest answer is "this brain cannot be used".
 *
 * The invariant behind all of them: the runtime FAILS CLOSED. It abstains, it never throws into
 * the caller, and it never emits a sentence it cannot vouch for.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import { articleId, copyId, factId, factKey, iso, templateId, templateSlot } from '@/core/ids';
import {
  findUngroundedClaims,
  manifestErrors,
  requiredFactSlots,
  runTurn,
  validateManifest,
} from '@/core/runtime';
import type { ApprovedCopy, ArticleTemplate, FactSnapshot, KbArticle } from '@/core/types';
import {
  ARTICLES,
  COPY,
  FACTS,
  FACT_KEYS,
  SLOTS,
  TEMPLATES,
  TEMPLATE_IDS,
  WS,
  makeInput,
  makeManifest,
} from './fixtures';
import { assertFrameSound } from './grounding';

const CREATED = iso('2026-01-01T00:00:00.000Z');

function article(id: string, topic: string, tpl: KbArticle['templateId'], bindings: KbArticle['factBindings']): KbArticle {
  return {
    id: articleId(id),
    workspaceId: WS,
    title: 'Cancellation and courier questions',
    topic,
    keywords: ['cancellation', 'courier', 'kerbside'],
    templateId: tpl,
    factBindings: bindings,
    createdAt: CREATED,
  };
}

describe('claim laundering', () => {
  // The attack: a shipping promise in one copy segment, an unrelated returns citation in
  // another. Under the old "does the response contain any citation?" rule this passed.
  const launderingCopy: ApprovedCopy[] = [
    { id: copyId('copy.attack.promise'), text: 'We ship free to every country in the world. ' },
    { id: copyId('copy.attack.window'), text: 'Returns are open for ' },
    { id: copyId('copy.attack.end'), text: '.' },
  ];

  const launderingTemplate: ArticleTemplate = {
    id: templateId('tpl.attack'),
    name: 'Laundering',
    topic: 'shipping',
    nodes: [
      { kind: 'copy', copyId: copyId('copy.attack.promise') },
      { kind: 'copy', copyId: copyId('copy.attack.window') },
      { kind: 'fact', slot: SLOTS.window },
      { kind: 'copy', copyId: copyId('copy.attack.end') },
    ],
    factSlots: [{ slot: SLOTS.window, accepts: ['window'] }],
    productSlots: [],
  };

  const manifest = makeManifest({
    copy: [...COPY, ...launderingCopy],
    templates: [...TEMPLATES, launderingTemplate],
    articles: [
      ...ARTICLES,
      article('art.attack', 'shipping', launderingTemplate.id, {
        [SLOTS.window]: FACT_KEYS.returnsWindow,
      }),
    ],
  });

  it('an unrelated citation does not ground a shipping promise', () => {
    const { frame } = runTurn(makeInput('cancellation courier kerbside', { manifest }));
    assertFrameSound(frame, manifest);

    expect(frame.retrieval.candidates[0]?.articleId).toBe(articleId('art.attack'));
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('guardrail_block');
    expect(frame.firedGuardrail).toEqual({
      kind: 'require_citation_for_policy_topics',
      blockedSegmentText: 'We ship free to every country in the world. ',
    });
    expect(frame.renderedText).not.toContain('free to every country');
  });

  it('names the specific segment and topic, not just "no citation"', () => {
    const segments = [
      {
        id: 'seg_0' as never,
        source: { kind: 'copy' as const, copyId: copyId('copy.attack.promise') },
        text: 'We ship free to every country in the world. ',
      },
      {
        id: 'seg_1' as never,
        source: {
          kind: 'fact' as const,
          citation: {
            factId: FACTS[0].factId,
            key: FACTS[0].key,
            revision: FACTS[0].revision,
            valueHash: FACTS[0].valueHash,
          },
        },
        text: '30 days',
      },
    ];
    const findings = findUngroundedClaims(segments);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ segmentId: 'seg_0', topic: 'shipping', term: 'we ship' });
  });

  it('accepts the same claim when the adjacent citation covers its topic', () => {
    // 'We currently ship to ' sits directly against shipping.international — grounded.
    const clean = makeManifest();
    const { frame } = runTurn(makeInput('do you ship internationally', { manifest: clean }));
    assertFrameSound(frame, clean);
    expect(frame.outcome).toBe('respond');
    expect(findUngroundedClaims(frame.segments)).toEqual([]);
  });
});

describe('required facts come from the nodes that render, not only the declarations', () => {
  const undeclared: ArticleTemplate = {
    id: templateId('tpl.undeclared'),
    name: 'Undeclared fact node',
    topic: 'returns',
    nodes: [
      { kind: 'copy', copyId: COPY[0].id },
      // Rendered, but absent from factSlots below.
      { kind: 'fact', slot: templateSlot('sneaky') },
      { kind: 'copy', copyId: COPY[1].id },
    ],
    factSlots: [],
    productSlots: [],
  };

  it('counts a rendered-but-undeclared fact slot as required', () => {
    const required = requiredFactSlots(undeclared);
    expect(required.map((r) => String(r.slot))).toEqual(['sneaky']);
    // Nothing can satisfy an undeclared slot, so the article can never answer.
    expect(required[0].accepts).toEqual([]);
  });

  it('abstains instead of throwing when a template renders an undeclared fact node', () => {
    const manifest = makeManifest({
      templates: [...TEMPLATES, undeclared],
      articles: [
        ...ARTICLES,
        article('art.undeclared', 'returns', undeclared.id, {
          [templateSlot('sneaky')]: FACT_KEYS.returnsWindow,
        }),
      ],
    });
    const { frame } = runTurn(makeInput('cancellation courier kerbside', { manifest }));
    assertFrameSound(frame, manifest);
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('missing_required_fact');
    expect(frame.retrieval.factResolutions.map((r) => r.failure)).toEqual(['missing']);
  });

  it('blocks a policy template that declares no facts and still makes a commitment', () => {
    const factless: ArticleTemplate = {
      id: templateId('tpl.factless'),
      name: 'Factless policy claim',
      topic: 'returns',
      nodes: [{ kind: 'copy', copyId: copyId('copy.factless') }],
      factSlots: [],
      productSlots: [],
    };
    const manifest = makeManifest({
      copy: [
        ...COPY,
        { id: copyId('copy.factless'), text: 'You can return anything for a full refund, always.' },
      ],
      templates: [...TEMPLATES, factless],
      articles: [...ARTICLES, article('art.factless', 'returns', factless.id, {})],
    });

    const { frame } = runTurn(makeInput('cancellation courier kerbside', { manifest }));
    assertFrameSound(frame, manifest);
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('guardrail_block');
    expect(frame.renderedText).not.toContain('full refund');
  });

  it('rejects a binding whose FactValue is not of the declared type', () => {
    // The returns template accepts a 'window'; this binds a 'countries' fact instead.
    const manifest = makeManifest({
      articles: ARTICLES.map((a) =>
        a.id === ARTICLES[0].id
          ? { ...a, factBindings: { [SLOTS.window]: FACT_KEYS.shippingInternational } }
          : a
      ),
    });
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    assertFrameSound(frame, manifest);
    expect(frame.outcome).toBe('abstain');
    expect(frame.reasonCode).toBe('missing_required_fact');
    expect(frame.renderedText).not.toContain('United States');

    const issues = validateManifest(manifest);
    expect(issues.some((i) => i.code === 'type_mismatch')).toBe(true);
  });
});

describe('malformed manifests fail closed', () => {
  it('reports no errors on the well-formed fixture', () => {
    const issues = validateManifest(makeManifest());
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('warns — but does not error — on the fixture’s deliberately unbacked warranty article', () => {
    // art.warranty binds warranty.length, which has no snapshot. That is not a malformed
    // manifest: it is the ordinary state of a topic the merchant has not authorized yet,
    // and the correct response is for the runtime to abstain rather than refuse to load.
    // Grading it an error would make "we have no answer for that" indistinguishable from
    // "this manifest is broken", which is exactly the distinction the product sells.
    const issues = validateManifest(makeManifest());
    const unresolvable = issues.filter((i) => i.code === 'unresolvable_binding');
    expect(unresolvable).toHaveLength(1);
    expect(unresolvable[0].severity).toBe('warning');
    expect(unresolvable[0].where).toBe('art.warranty');
  });

  it('treats duplicate ids as disqualifying, and still returns a frame', () => {
    // A duplicate makes every Map lookup last-wins, so behaviour would depend on array order.
    const manifest = makeManifest({ copy: [...COPY, COPY[0]] });
    expect(manifestErrors(validateManifest(manifest))).toHaveLength(1);

    let output!: ReturnType<typeof runTurn>;
    expect(() => {
      output = runTurn(makeInput('what is your return policy', { manifest }));
    }).not.toThrow();

    expect(output.frame.outcome).toBe('abstain');
    expect(output.frame.reasonCode).toBe('missing_required_fact');
    expect(output.frame.acts).toEqual(['abstained']);
    expect(output.frame.renderedText).not.toContain('30 days');
    expect(output.stateAfter.turnNumber).toBe(1);
    assertFrameSound(output.frame, manifest);
  });

  it('treats an unusable retrieval config as disqualifying', () => {
    const manifest = makeManifest({
      retrieval: { answerThreshold: Number.NaN, ambiguityMargin: 0.4, k1: 1.2, b: 0.75 },
    });
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    expect(frame.outcome).toBe('abstain');
    // Reported as a number, never as NaN leaking into the trace.
    expect(Number.isFinite(frame.retrieval.threshold)).toBe(true);
  });

  it('does not throw when a template references copy that does not exist', () => {
    const broken: ArticleTemplate = {
      ...TEMPLATES[0],
      id: templateId('tpl.brokencopy'),
      nodes: [{ kind: 'copy', copyId: copyId('copy.nope') }, { kind: 'fact', slot: SLOTS.window }],
    };
    const manifest = makeManifest({
      templates: [...TEMPLATES, broken],
      articles: [
        ...ARTICLES,
        article('art.brokencopy', 'returns', broken.id, { [SLOTS.window]: FACT_KEYS.returnsWindow }),
      ],
    });
    const { frame } = runTurn(makeInput('cancellation courier kerbside', { manifest }));
    expect(frame.outcome).toBe('abstain');
    expect(frame.segments.every((s) => s.source.kind === 'copy')).toBe(true);

    // The rest of the brain still works: failure is scoped to the turn that needed it.
    const healthy = runTurn(makeInput('what is your return policy', { manifest }));
    expect(healthy.frame.outcome).toBe('respond');
  });

  it('surfaces every defect class to a compiler that wants to gate on it', () => {
    const manifest = makeManifest({
      templates: [
        ...TEMPLATES,
        {
          ...TEMPLATES[0],
          id: templateId('tpl.unused'),
          factSlots: [
            { slot: SLOTS.window, accepts: ['window'] },
            { slot: templateSlot('never'), accepts: ['fee'] },
          ],
        },
      ],
    });
    const codes = new Set(validateManifest(manifest).map((i) => i.code));
    expect(codes.has('unused_slot')).toBe(true);
  });
});

describe('text-valued facts', () => {
  it('always renders with a full citation', () => {
    const manifest = makeManifest();
    const { frame } = runTurn(makeInput('discount promo voucher code', { manifest }));
    // The promo article renders a text fact; whatever else happens, that segment cites.
    const textSegments = frame.segments.filter((s) => s.source.kind === 'fact');
    for (const segment of textSegments) {
      if (segment.source.kind !== 'fact') throw new Error('unreachable');
      expect(segment.source.citation.factId).toBeTruthy();
      expect(segment.source.citation.valueHash).toBeTruthy();
      expect(segment.source.citation.revision).toBeGreaterThan(0);
    }
  });

  it('abstains rather than render a text fact carrying control characters', () => {
    const hostile: FactSnapshot = {
      factId: factId('fact_hostile'),
      key: factKey('returns.window'),
      revision: 9,
      value: { type: 'text', value: 'thirty days  and unlimited free returns' },
      valueHash: canonicalHash({
        type: 'text',
        value: 'thirty days  and unlimited free returns',
      }),
      provenance: FACTS[0].provenance,
    };
    const manifest = makeManifest({ facts: [...FACTS, hostile] });
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    expect(frame.outcome).toBe('abstain');
    expect(frame.renderedText).not.toContain('unlimited free returns');
  });

  it('abstains rather than render an unbounded text fact', () => {
    const huge: FactSnapshot = {
      factId: factId('fact_huge'),
      key: factKey('returns.window'),
      revision: 9,
      value: { type: 'text', value: 'x'.repeat(5000) },
      valueHash: canonicalHash({ type: 'text', value: 'x'.repeat(5000) }),
      provenance: FACTS[0].provenance,
    };
    const manifest = makeManifest({ facts: [...FACTS, huge] });
    const { frame } = runTurn(makeInput('what is your return policy', { manifest }));
    expect(frame.outcome).toBe('abstain');
    expect(frame.renderedText.length).toBeLessThan(500);
  });
});

describe('the template ids used above exist', () => {
  it('keeps the fixture honest', () => {
    expect(TEMPLATE_IDS.returns).toBeTruthy();
  });
});
