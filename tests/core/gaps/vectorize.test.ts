/**
 * The vector space must be a pure function of the corpus — not of the order it arrived in.
 * Everything downstream (clusters, labels, exemplars, suggested keys) inherits its determinism
 * from here, so this file also guards the source-level bans: no Math.random, no Date.now, no
 * localeCompare anywhere in src/core/gaps.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAP_ANALYSIS_CONFIG } from '@/core/gaps/config';
import { buildVectorSpace, cosine, expandQuestion } from '@/core/gaps/vectorize';
import { CORPUS, shuffle } from './fixtures';

const CONFIG = DEFAULT_GAP_ANALYSIS_CONFIG;

describe('expandQuestion', () => {
  it('normalizes surface variants onto one term', () => {
    const terms = (q: string) => expandQuestion(q, CONFIG).map((t) => t.term);
    expect(terms('whats the shipping cost to germany')).toContain('ship');
    expect(terms('do you ship to canada?')).toContain('ship');
    expect(terms('can I get these sent to the UK')).toContain('send');
  });

  it('adds a concept token for a recognized marker, and weights it above a raw word', () => {
    const expanded = expandQuestion('do you ship to canada?', CONFIG);
    expect(expanded).toEqual([
      { term: 'canada', weight: 1 },
      { term: 'geo:international', weight: CONFIG.conceptWeight },
      { term: 'ship', weight: 1 },
    ]);
  });

  it('matches multi-word markers as whole phrases only', () => {
    const terms = (q: string) => expandQuestion(q, CONFIG).map((t) => t.term);
    expect(terms('do u ship outside the us')).toContain('geo:international');
    // 'us' on its own is domestic and must not trip the international concept.
    expect(terms('do you ship anywhere in the us')).not.toContain('geo:international');
  });

  it('returns terms in sorted order', () => {
    const terms = expandQuestion('Do you deliver to Australia, and if so how much is postage?', CONFIG)
      .map((t) => t.term);
    expect([...terms].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(terms);
  });
});

describe('buildVectorSpace', () => {
  it('builds a sorted vocabulary and processes documents in gapId order', () => {
    const space = buildVectorSpace(CORPUS, CONFIG);
    expect([...space.vocabulary].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(
      space.vocabulary
    );
    expect(new Set(space.vocabulary).size).toBe(space.vocabulary.length);
    expect([...space.gapIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(space.gapIds);
  });

  it('is invariant to the order of the input array', () => {
    const baseline = buildVectorSpace(CORPUS, CONFIG);
    for (const seed of [1, 7, 42, 1234, 99991]) {
      const shuffled = buildVectorSpace(shuffle(CORPUS, seed), CONFIG);
      expect(shuffled.vocabulary).toEqual(baseline.vocabulary);
      expect(shuffled.idf).toEqual(baseline.idf);
      expect(shuffled.gapIds).toEqual(baseline.gapIds);
      for (const id of baseline.gapIds) {
        expect(shuffled.vectors.get(id)).toEqual(baseline.vectors.get(id));
      }
    }
  });

  it('L2-normalizes every vector', () => {
    const space = buildVectorSpace(CORPUS, CONFIG);
    for (const id of space.gapIds) {
      const vector = space.vectors.get(id)!;
      const norm = Math.sqrt(vector.values.reduce((acc, v) => acc + v * v, 0));
      expect(norm).toBeCloseTo(1, 12);
      expect([...vector.indices].sort((a, b) => a - b)).toEqual(vector.indices);
    }
  });

  it('keeps a term present in every document from collapsing to zero weight', () => {
    const space = buildVectorSpace(CORPUS, CONFIG);
    for (const value of space.idf) expect(value).toBeGreaterThan(0);
  });

  it('cosine is symmetric, self-similarity is 1, and disjoint questions score 0', () => {
    const space = buildVectorSpace(CORPUS, CONFIG);
    const a = space.vectors.get(CORPUS[0].id)!;
    const b = space.vectors.get(CORPUS[9].id)!;
    expect(cosine(a, b)).toBeCloseTo(cosine(b, a), 15);
    expect(cosine(a, a)).toBeCloseTo(1, 12);

    const disjoint = buildVectorSpace(
      [
        { ...CORPUS[0], id: CORPUS[0].id, question: 'aardvark zeppelin' },
        { ...CORPUS[1], id: CORPUS[1].id, question: 'quartz kumquat' },
      ],
      CONFIG
    );
    expect(
      cosine(disjoint.vectors.get(CORPUS[0].id)!, disjoint.vectors.get(CORPUS[1].id)!)
    ).toBe(0);
  });

  it('handles an empty corpus', () => {
    const space = buildVectorSpace([], CONFIG);
    expect(space.vocabulary).toEqual([]);
    expect(space.gapIds).toEqual([]);
  });
});

describe('source-level determinism bans', () => {
  const dir = join(process.cwd(), 'src/core/gaps');
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));

  it.each(files)('%s uses no nondeterministic primitive', (file) => {
    const source = readFileSync(join(dir, file), 'utf8');
    // Strip comments: the bans are on CODE, and the comments explain why the bans exist.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/Math\.random/);
    expect(code).not.toMatch(/Date\.now/);
    expect(code).not.toMatch(/localeCompare/);
    expect(code).not.toMatch(/new Intl\./);
  });
});
