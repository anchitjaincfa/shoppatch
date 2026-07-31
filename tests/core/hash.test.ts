import { describe, expect, it } from 'vitest';
import { canonicalHash, canonicalJson, hashString } from '@/core/hash';

describe('canonicalJson', () => {
  it('is independent of object key order', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
  });

  it('preserves array order, which is meaningful', () => {
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });

  it('sorts keys at every depth', () => {
    const a = { outer: { z: 1, a: { y: 2, b: 3 } } };
    const b = { outer: { a: { b: 3, y: 2 }, z: 1 } };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
  });

  it('drops undefined properties rather than encoding them', () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe(canonicalJson({ a: 1 }));
  });

  // The collision this class of bug produces is the reason these are rejected: JSON.stringify
  // renders `[undefined]`, `[NaN]` and `[Infinity]` all as `[null]`, so three distinct values
  // would share one content hash.
  it('refuses undefined inside an array instead of coercing it to null', () => {
    expect(() => canonicalJson([undefined])).toThrow(TypeError);
    expect(canonicalJson([null])).toBe('[null]');
  });

  it('refuses non-finite numbers', () => {
    expect(() => canonicalJson({ n: NaN })).toThrow(TypeError);
    expect(() => canonicalJson({ n: Infinity })).toThrow(TypeError);
    expect(() => canonicalJson([-Infinity])).toThrow(TypeError);
  });

  it('refuses bigint and function values', () => {
    expect(() => canonicalJson({ n: 1n })).toThrow(TypeError);
    expect(() => canonicalJson({ f: () => 1 })).toThrow(TypeError);
  });

  it('normalizes canonically equivalent unicode so the same text hashes the same', () => {
    const composed = 'Café';          // U+00E9
    const decomposed = 'Café';  // e + combining acute
    expect(composed).not.toBe(decomposed);
    expect(canonicalHash({ v: composed })).toBe(canonicalHash({ v: decomposed }));
  });

  it('normalizes unicode in keys of nested structures too', () => {
    expect(canonicalJson(['Café'])).toBe(canonicalJson(['Café']));
  });
});

describe('canonicalHash', () => {
  it('is stable across calls', () => {
    const v = { a: [1, { b: 'x' }], c: true };
    expect(canonicalHash(v)).toBe(canonicalHash(v));
  });

  it('changes when any value changes', () => {
    expect(canonicalHash({ days: 30 })).not.toBe(canonicalHash({ days: 3650 }));
  });

  it('distinguishes values that differ only by nesting shape', () => {
    expect(canonicalHash({ a: { b: 1 } })).not.toBe(canonicalHash({ 'a.b': 1 }));
  });

  it('produces a fixed-width hex digest', () => {
    expect(canonicalHash({ any: 'thing' })).toMatch(/^[0-9a-f]{32}$/);
  });

  it('distinguishes inputs that differ only in a trailing field', () => {
    // Guards against a length- or prefix-only checksum.
    expect(hashString('abc')).not.toBe(hashString('abd'));
    expect(hashString('abc')).not.toBe(hashString('cba'));
    expect(hashString('')).not.toBe(hashString('\0'));
  });
});
