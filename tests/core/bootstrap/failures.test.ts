/**
 * Bootstrap must never report a workspace it did not build.
 *
 * Every seeding write returns an OpResult and this module used to read only the `.ok` flag,
 * and only to decide whether it had written anything — so a store that rejected a third of
 * the fact ledger still produced a confident "55 conversations, N gaps" report, and the
 * workspace rendered as healthy while answering differently. These tests pin the opposite
 * behaviour: every non-`immutable` failure is collected, named, and (by default) thrown.
 *
 * `immutable` is the one result that is NOT a failure — it is the store saying "already
 * there", which is what makes a second bootstrap a no-op instead of a duplicate corpus.
 */

import { describe, expect, it } from 'vitest';

import { bootstrapWorkspace } from '@/core/bootstrap';
import { IdFactory } from '@/core/ids';
import { ACTOR_IDS, buildSeed, type Seed } from '@/core/seed';
import { MemoryWorkspaceStore } from '@/store/memory';
import type { DemoWorkspaceStore, OpResult, PolicyFact, ProvenanceSource } from '@/core/types';

/** A few scripts is enough: this file is about write results, not about the corpus. */
function smallSeed(): Seed {
  const seed = buildSeed();
  return { ...seed, conversationScripts: seed.conversationScripts.slice(0, 3) };
}

function makeStore(seed: Seed): MemoryWorkspaceStore {
  let ms = Date.UTC(2026, 6, 30, 12, 0, 0);
  const clock = () => ms++;
  return new MemoryWorkspaceStore({
    context: {
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      actor: seed.actors.find((a) => a.id === ACTOR_IDS.agencyAdmin)!,
    },
    seed: { workspace: seed.workspace, bot: seed.bot, primaryVersion: seed.version },
    clock,
    ids: new IdFactory(clock),
  });
}

/** Same store, with specific methods replaced. Everything else delegates untouched. */
function wrap(
  store: DemoWorkspaceStore,
  overrides: Partial<DemoWorkspaceStore>
): DemoWorkspaceStore {
  return new Proxy(store, {
    get(target, prop, receiver) {
      if (prop in overrides) return (overrides as Record<string | symbol, unknown>)[prop];
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as DemoWorkspaceStore;
}

const refused: OpResult<never> = {
  ok: false,
  code: 'invalid',
  message: 'the store refused this row',
};

describe('bootstrap reports what it actually wrote', () => {
  it('seeds a complete corpus and reports no failures', async () => {
    const seed = smallSeed();
    const result = await bootstrapWorkspace(makeStore(seed), { seed });

    expect(result.failures).toEqual([]);
    expect(result.turns).toBe(seed.conversationScripts.reduce((n, s) => n + s.utterances.length, 0));
    expect(result.replayed).toBe(false);
  }, 60_000);

  it('treats `immutable` as already-present, so a second run is a silent no-op', async () => {
    const seed = smallSeed();
    const store = makeStore(seed);

    await bootstrapWorkspace(store, { seed });
    const again = await bootstrapWorkspace(store, { seed });

    // Not a single failure, even though every insert-only write was refused as immutable.
    expect(again.failures).toEqual([]);
    expect(again.replayed).toBe(true);
    expect((await store.listConversations()).length).toBe(seed.conversationScripts.length);
  }, 60_000);

  it('THROWS when the fact ledger cannot be written — a short ledger is not a warning', async () => {
    const seed = smallSeed();
    const store = makeStore(seed);
    const missing = seed.facts[1]!;
    const brittle = wrap(store, {
      insertFactRevision: async (fact: PolicyFact) =>
        fact.id === missing.id ? refused : store.insertFactRevision(fact),
    });

    await expect(bootstrapWorkspace(brittle, { seed })).rejects.toThrow(
      new RegExp(`fact ${escapeRegExp(String(missing.key))}@${missing.revision}`)
    );
  }, 60_000);

  it('stops BEFORE replaying, because a corpus replayed without its facts measures the bug', async () => {
    const seed = smallSeed();
    const store = makeStore(seed);
    const brittle = wrap(store, {
      insertSource: async (source: ProvenanceSource) =>
        source.id === seed.sources[0]!.id ? refused : store.insertSource(source),
    });

    await expect(bootstrapWorkspace(brittle, { seed })).rejects.toThrow(
      /knowledge and suite phase/
    );
    // Nothing was replayed, so nothing claims to be evidence of what the bot did.
    expect(await store.listConversations()).toEqual([]);
    expect(await store.listBotRuns()).toEqual([]);
  }, 60_000);

  it('returns the failures instead of throwing under `strict: false`', async () => {
    const seed = smallSeed();
    const store = makeStore(seed);
    const brittle = wrap(store, {
      insertSource: async (source: ProvenanceSource) =>
        source.id === seed.sources[0]!.id ? refused : store.insertSource(source),
    });

    const result = await bootstrapWorkspace(brittle, { seed, strict: false });

    expect(result.failures.length).toBe(1);
    expect(result.failures[0].step).toBe('source');
    expect(result.failures[0].target).toBe(String(seed.sources[0]!.id));
    expect(result.failures[0].code).toBe('invalid');
  }, 60_000);

  it('names a refused turn rather than reporting a conversation that is half there', async () => {
    const seed = smallSeed();
    const store = makeStore(seed);
    let turn = 0;
    const brittle = wrap(store, {
      recordChatTurn: async (input: Parameters<DemoWorkspaceStore['recordChatTurn']>[0]) => {
        turn += 1;
        return turn === 2 ? refused : store.recordChatTurn(input);
      },
    });

    await expect(bootstrapWorkspace(brittle, { seed })).rejects.toThrow(/turn [\w-]+#\d/);
  }, 60_000);
});

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
