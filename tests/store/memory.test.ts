import { MemoryWorkspaceStore } from '@/store/memory';
import { runConformanceSuite } from './conformance';
import { CONTEXT, makeSeed, testClock } from './fixtures';

runConformanceSuite('MemoryWorkspaceStore', async () => {
  return new MemoryWorkspaceStore({
    context: CONTEXT,
    seed: makeSeed(),
    clock: testClock(),
  });
});
