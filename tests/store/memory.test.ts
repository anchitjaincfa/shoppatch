import type { Actor } from '@/core/types';
import { MemoryWorkspaceStore } from '@/store/memory';
import { runConformanceSuite } from './conformance';
import { ACTOR, CONTEXT, makeSeed, testClock } from './fixtures';

runConformanceSuite('MemoryWorkspaceStore', async (actor: Actor = ACTOR) => {
  return new MemoryWorkspaceStore({
    context: { ...CONTEXT, actor },
    seed: makeSeed(),
    clock: testClock(),
  });
});
