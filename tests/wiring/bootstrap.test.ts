/**
 * The workspace must be honest about whether it was actually seeded.
 *
 * Two defects lived here, and they compound:
 *
 *  1. `bootstrapWorkspace` collected failed writes into `warnings: string[]`, and the
 *     provider dropped them before setting `status.phase = 'ready'`. A workspace missing
 *     rows rendered as a healthy one, and every count on every screen was wrong by them.
 *
 *  2. the resume check was "are there some conversations?" — which passes for the exact
 *     database a closed tab leaves behind: all the conversations present, half of them with
 *     no turns. Resuming from that understates the gap count, the trend chart and every
 *     cluster, permanently and silently.
 *
 * So: `report.ok` is false if ANY write failed, `inspectCorpus` checks the corpus against the
 * scripts that produced it, and `controller.initialize()` returns a failure — which the
 * provider renders as `status.phase === 'error'` — rather than a workspace.
 */

import { describe, expect, it } from 'vitest';

import { IdFactory } from '@/core/ids';
import { ACTOR_IDS, buildSeed, type Seed } from '@/core/seed';
import { MemoryWorkspaceStore } from '@/store/memory';
import {
  bootstrapWorkspace,
  describeBootstrapFailures,
  inspectCorpus,
  seededConversationId,
} from '@/lib/workspace/bootstrap';
import { createWorkspaceClock, createWorkspaceController } from '@/lib/workspace/controller';
import type { DemoWorkspaceStore, OpResult, PolicyFact } from '@/core/types';

/** Four scripts is plenty: these tests are about completeness rules, not corpus size. */
function smallSeed(scripts = 4): Seed {
  const seed = buildSeed();
  return { ...seed, conversationScripts: seed.conversationScripts.slice(0, scripts) };
}

function makeStore(seed: Seed) {
  const clock = createWorkspaceClock(() => Date.UTC(2026, 6, 30, 12, 0, 0));
  const ids = new IdFactory(clock.now);
  const store = new MemoryWorkspaceStore({
    context: {
      workspaceId: seed.workspace.id,
      botId: seed.bot.id,
      actor: seed.actors.find((a) => a.id === ACTOR_IDS.agencyAdmin)!,
    },
    seed: { workspace: seed.workspace, bot: seed.bot, primaryVersion: seed.version },
    clock: clock.now,
    ids,
  });
  return { store, clock, ids };
}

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

const refused: OpResult<never> = { ok: false, code: 'invalid', message: 'the store refused this row' };

describe('seeding reports every write it did not make', () => {
  it('is ok on a clean run, and idempotent on a second one', async () => {
    const seed = smallSeed();
    const { store, clock } = makeStore(seed);

    const first = await bootstrapWorkspace({ store, seed, setClock: clock.set });
    expect(first.failures).toEqual([]);
    expect(first.ok).toBe(true);
    expect(first.turns).toBe(seed.conversationScripts.reduce((n, s) => n + s.utterances.length, 0));

    const second = await bootstrapWorkspace({ store, seed, setClock: clock.set });
    // Everything collides as `immutable`, which means "already there" — not a failure.
    expect(second.ok).toBe(true);
    expect(second.failures).toEqual([]);
  }, 60_000);

  it('names a failed fact insert instead of shrugging it off as a warning', async () => {
    const seed = smallSeed();
    const { store, clock } = makeStore(seed);
    const missing = seed.facts[2]!;
    const brittle = wrap(store, {
      insertFactRevision: async (fact: PolicyFact) =>
        fact.id === missing.id ? refused : store.insertFactRevision(fact),
    });

    const report = await bootstrapWorkspace({ store: brittle, seed, setClock: clock.set });

    expect(report.ok).toBe(false);
    expect(report.failures.map((f) => f.step)).toContain('facts');
    expect(report.failures[0].target).toBe(`${missing.key}@${missing.revision}`);
    expect(describeBootstrapFailures(report)).toMatch(/incomplete/);
  }, 60_000);
});

describe('resuming only when the corpus is genuinely complete', () => {
  it('an empty store is not complete', async () => {
    const seed = smallSeed();
    const { store } = makeStore(seed);

    const status = await inspectCorpus(store, seed);
    expect(status.complete).toBe(false);
    expect(status.problems.join(' ')).toMatch(/seeded conversations are missing/);
  });

  it('a fully seeded store is complete', async () => {
    const seed = smallSeed();
    const { store, clock } = makeStore(seed);
    await bootstrapWorkspace({ store, seed, setClock: clock.set });

    const status = await inspectCorpus(store, seed);
    expect(status.problems).toEqual([]);
    expect(status.complete).toBe(true);
    expect(status.conversations).toBe(seed.conversationScripts.length);
  }, 60_000);

  it('★ a conversation with missing turns is NOT complete — the old check said it was', async () => {
    const seed = smallSeed();
    const { store, clock } = makeStore(seed);

    // Exactly the shape a bootstrap killed mid-replay leaves: the conversation row exists,
    // its later turns do not. The old resume test — "are there some conversations?" — was
    // satisfied by this, so the workspace resumed from it and under-reported forever.
    const victim = seededConversationId(seed.conversationScripts[1]!.externalId);
    const brittle = wrap(store, {
      recordChatTurn: async (input: Parameters<DemoWorkspaceStore['recordChatTurn']>[0]) =>
        input.conversationId === victim ? refused : store.recordChatTurn(input),
    });
    await bootstrapWorkspace({ store: brittle, seed, setClock: clock.set });

    // The conversation is there…
    expect((await store.listConversations()).some((c) => c.id === victim)).toBe(true);
    // …and the corpus is still not complete, and says why.
    const status = await inspectCorpus(store, seed);
    expect(status.complete).toBe(false);
    expect(status.problems.join(' ')).toMatch(/fewer bot runs than their script has turns/);
  }, 60_000);
});

describe('the provider is told to render an error, not a workspace', () => {
  it('initialize() fails loudly when seeding failed, and names what is missing', async () => {
    const seed = smallSeed();
    const { store, clock, ids } = makeStore(seed);
    const missing = seed.facts[1]!;
    const brittle = wrap(store, {
      insertFactRevision: async (fact: PolicyFact) =>
        fact.id === missing.id ? refused : store.insertFactRevision(fact),
    });

    const statuses: string[] = [];
    const controller = createWorkspaceController({
      store: brittle,
      seed,
      ids,
      clock,
      observer: { onStatus: (s) => statuses.push(s.phase) },
    });

    const result = await controller.initialize();

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(new RegExp(String(missing.key)));
      expect(result.report?.ok).toBe(false);
    }
    // It got as far as seeding and never claimed to be ready.
    expect(statuses).toContain('seeding');
    expect(statuses).not.toContain('ready');
  }, 60_000);

  it('initialize() succeeds and loads a snapshot when seeding is clean', async () => {
    const seed = smallSeed();
    const { store, clock, ids } = makeStore(seed);
    const controller = createWorkspaceController({ store, seed, ids, clock });

    const result = await controller.initialize();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.seeded).toBe(true);
      expect(result.loaded.snapshot.conversations.length).toBe(seed.conversationScripts.length);
    }

    // And the clock is back to real time afterwards, so nothing written from here on carries
    // a replayed timestamp from thirty days ago.
    expect(clock.now()).toBe(Date.UTC(2026, 6, 30, 12, 0, 0));
  }, 60_000);
});
