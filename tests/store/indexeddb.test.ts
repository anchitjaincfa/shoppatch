import 'fake-indexeddb/auto';

import { afterEach, describe, expect, it } from 'vitest';
import { IndexedDbWorkspaceStore } from '@/store/indexeddb';
import type { Actor } from '@/core/types';
import { runConformanceSuite } from './conformance';
import { ACTOR, CONTEXT, makeSeed, makeVersion, testClock, at, freshKey } from './fixtures';

// Each test gets its own database so a leaked row cannot make a later test pass.
let databaseSequence = 0;

function newStore(overrides: Partial<ConstructorParameters<typeof IndexedDbWorkspaceStore>[0]> = {}) {
  databaseSequence += 1;
  return new IndexedDbWorkspaceStore({
    context: CONTEXT,
    seed: makeSeed(),
    clock: testClock(),
    databaseName: `shoppatch-conformance-${databaseSequence}-v1`,
    ...overrides,
  });
}

runConformanceSuite('IndexedDbWorkspaceStore', async (actor: Actor = ACTOR) => {
  const store = newStore({ context: { ...CONTEXT, actor } });
  // Force the connection open (and the seed to land) before the suite runs.
  await store.getWorkspace();
  return store;
});

describe('IndexedDbWorkspaceStore — adapter specifics', () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  afterEach(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete (globalThis as { navigator?: unknown }).navigator;
  });

  it('takes a Web Lock around every command when navigator.locks is available', async () => {
    const held: string[] = [];
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          async request(name: string, callback: () => Promise<unknown>) {
            held.push(name);
            return callback();
          },
        },
      },
    });

    const store = newStore();
    await store.getWorkspace();
    await store.insertVersion(makeVersion({ id: 'ver_locked', createdAt: at(10) }));
    await store.previewCandidate({
      candidateVersionId: makeVersion({ id: 'ver_locked' }).id,
      expectedGeneration: 0,
      idempotencyKey: freshKey(),
    });

    // Bootstrap + the two commands. Reads deliberately do not take the lock.
    expect(held.length).toBeGreaterThanOrEqual(3);
    expect(held.every((n) => n.startsWith('shoppatch-conformance-'))).toBe(true);
    expect((await store.listVersions()).map((v) => v.id)).toContain('ver_locked');
  });

  it('persists across store instances sharing a database name, and reopens after close()', async () => {
    databaseSequence += 1;
    const databaseName = `shoppatch-persistence-${databaseSequence}-v1`;

    const first = new IndexedDbWorkspaceStore({
      context: CONTEXT,
      seed: makeSeed(),
      clock: testClock(),
      databaseName,
    });
    await first.insertVersion(makeVersion({ id: 'ver_persisted', createdAt: at(10) }));
    await first.close();

    const second = new IndexedDbWorkspaceStore({
      context: CONTEXT,
      seed: makeSeed(),
      clock: testClock(),
      databaseName,
    });
    // Re-seeding must not happen: the workspace row already exists.
    expect((await second.listVersions()).map((v) => v.id)).toEqual(['ver_seed', 'ver_persisted']);
    expect(await second.listAudit()).toHaveLength(1);
    await second.close();
  });
});
