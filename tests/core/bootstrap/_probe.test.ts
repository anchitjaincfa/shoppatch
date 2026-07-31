import { describe, it } from 'vitest';
import { buildSeed } from '@/core/seed';
import { runTurn, buildSearchIndex, searchArticles } from '@/core/runtime';
import type { ConversationState, SlotName } from '@/core/types';

const empty = (): ConversationState => ({
  activePlaybookId: null,
  slots: {} as Record<SlotName, string>,
  turnNumber: 0,
  handledObjections: [],
});

describe('probe', () => {
  it('prints', () => {
    const seed = buildSeed();
    const index = buildSearchIndex(seed.manifest);
    const lines: string[] = [];
    for (const script of seed.conversationScripts) {
      lines.push(`\n### ${script.externalId} [${script.category}/${script.expectation}] ${script.label}`);
      let state = empty();
      const history: { role: 'shopper' | 'bot' | 'agent'; text: string }[] = [];
      for (const u of script.utterances) {
        const out = runTurn(
          { manifest: seed.manifest, overlay: seed.overlay, stateBefore: state, shopperMessage: u, history: [...history] },
          { index }
        );
        const f = out.frame;
        const scored = searchArticles(index, u, seed.manifest.retrieval);
        const top3 = scored.slice(0, 3).map((s) => `${s.articleId}=${s.score.toFixed(2)}`).join(' ');
        lines.push(
          `  > ${u}\n    ${f.outcome}/${f.reasonCode} pb=${f.playbookId ?? '-'} intent=${f.intent} acts=[${f.acts.join(',')}] sel=${f.retrieval.selectedArticleId ?? '-'} ask=${f.askedSlot ?? '-'}\n    top: ${top3}`
        );
        history.push({ role: 'shopper', text: u });
        history.push({ role: 'bot', text: f.renderedText });
        state = out.stateAfter;
      }
    }
    console.log(lines.join('\n'));
  });
});
