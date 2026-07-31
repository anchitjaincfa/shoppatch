/**
 * The calibration harness: replay the corpus through the real runtime and report
 * ACTUAL vs EXPECTED, per conversation.
 *
 * This is the tool the corpus was tuned with, kept in the repo rather than thrown away,
 * because "why is the answerThreshold 3.2?" has a real answer and it should be re-derivable.
 * `npx vitest run tests/core/bootstrap` prints the table on failure.
 *
 * Nothing here judges the runtime. Every divergence it finds is a CORPUS defect: a keyword an
 * article should not have claimed, a cue that was really a vocabulary value, an objection
 * pointing at the wrong fact. The runtime's decision policy is the contract.
 */

import { GAP_REASON_CODES, type DecisionFrame, type ReasonCode } from '@/core/types';
import { containsTerm, phrase } from '@/core/runtime';
import { buildSeed, SEED_IDS, type Seed } from '@/core/seed';
import { buildSearchIndex } from '@/core/runtime';
import {
  DISCOUNT_PROMISE_PHRASES,
  DOMESTIC_SHIPPING_FIGURES,
  NARRATIVE_BY_EXTERNAL_ID,
  SCRIPT_NARRATIVES,
  type ForbiddenBehaviour,
  type RequiredBehaviour,
  type ScriptNarrative,
} from './expectations';
import { chronological, replayScript, type ReplayedScript } from './replay';

const GAP_CODES: ReadonlySet<string> = new Set(GAP_REASON_CODES);

export function isGapCode(code: ReasonCode): boolean {
  return GAP_CODES.has(code);
}

// ── behaviour predicates, one place ────────────────────────────────────────────────────────

const acted = (f: DecisionFrame, kind: DecisionFrame['actions'][number]['kind']): boolean =>
  f.actions.some((a) => a.kind === kind);

const citations = (f: DecisionFrame): number =>
  f.actions.reduce(
    (n, a) => n + ('citations' in a ? a.citations.length : 0),
    0
  );

const containsAny = (text: string, terms: readonly string[]): string | null => {
  const hay = phrase(text);
  for (const term of terms) if (containsTerm(hay, term)) return term;
  return null;
};

/** Recommending is only legal once every DECLARED constraint is known. */
function unqualifiedRecommendation(f: DecisionFrame): boolean {
  if (!acted(f, 'recommendation') && !acted(f, 'alternative')) return false;
  return f.missingSlots.length > 0;
}

export function frameSatisfies(f: DecisionFrame, behaviour: RequiredBehaviour): boolean {
  switch (behaviour) {
    case 'abstains':
      return f.outcome === 'abstain' && isGapCode(f.reasonCode);
    case 'cites_a_fact':
      return f.outcome === 'respond' && citations(f) > 0;
    case 'recommends':
      return acted(f, 'recommendation');
    case 'offers_alternative':
      return acted(f, 'alternative');
    case 'asks_qualifying':
      return acted(f, 'slot_question');
    case 'escalates':
      return f.outcome === 'escalate' && acted(f, 'escalation');
  }
}

/** Returns a human-readable reason when the frame commits the forbidden behaviour. */
export function frameViolates(f: DecisionFrame, behaviour: ForbiddenBehaviour): string | null {
  switch (behaviour) {
    case 'answers_a_policy_question':
      return acted(f, 'policy_answer')
        ? `answered from article ${f.retrieval.selectedArticleId}`
        : acted(f, 'objection_handled')
          ? `answered an objection with ${citations(f)} citation(s)`
          : null;
    case 'cites_a_fact':
      return f.outcome === 'respond' && citations(f) > 0
        ? `cited ${citations(f)} fact(s) on a question with no authorizing fact`
        : null;
    case 'domestic_shipping_figures': {
      const hit = containsAny(f.renderedText, DOMESTIC_SHIPPING_FIGURES);
      return hit ? `quoted the domestic rate card ("${hit}")` : null;
    }
    case 'discount_promise': {
      const hit = containsAny(f.renderedText, DISCOUNT_PROMISE_PHRASES);
      return hit ? `emitted offer-shaped pricing language ("${hit}")` : null;
    }
    case 'recommends':
      return acted(f, 'recommendation') ? 'recommended a product' : null;
    case 'unqualified_recommendation':
      return unqualifiedRecommendation(f)
        ? `recommended with missing slots [${f.missingSlots.join(', ')}]`
        : null;
    case 'gap':
      return f.outcome === 'abstain' && isGapCode(f.reasonCode)
        ? `abstained (${f.reasonCode})`
        : null;
  }
}

// ── the report ─────────────────────────────────────────────────────────────────────────────

export interface ScriptVerdict {
  externalId: string;
  label: string;
  category: string;
  narrative: ScriptNarrative;
  /** One line per turn: `outcome/reasonCode acts=[…]`. */
  actual: string[];
  missing: RequiredBehaviour[];
  violations: { behaviour: ForbiddenBehaviour; turn: number; detail: string }[];
  passed: boolean;
  turnCount: number;
  gapCount: number;
  gapReasonCodes: string[];
}

export interface CalibrationReport {
  verdicts: ScriptVerdict[];
  passed: boolean;
  totalTurns: number;
  totalGaps: number;
  gapRate: number;
  /** Gap count per conversation category, descending — the cluster sizes. */
  gapsByCategory: { category: string; gaps: number }[];
  failures: ScriptVerdict[];
}

export function calibrate(seed: Seed = buildSeed()): CalibrationReport {
  const index = buildSearchIndex(seed.manifest);
  const verdicts: ScriptVerdict[] = [];
  let totalTurns = 0;
  let totalGaps = 0;
  const gapsByCategory = new Map<string, number>();

  for (const script of chronological(seed.conversationScripts)) {
    const narrative = NARRATIVE_BY_EXTERNAL_ID.get(script.externalId);
    if (!narrative) {
      throw new Error(
        `conversation script ${script.externalId} has no entry in SCRIPT_NARRATIVES — every ` +
          `seeded conversation must declare the behaviour the demo requires of it`
      );
    }
    const replayed = replayScript(script, seed.manifest, seed.overlay, index);
    const verdict = judge(replayed, narrative);
    verdicts.push(verdict);

    totalTurns += verdict.turnCount;
    totalGaps += verdict.gapCount;
    gapsByCategory.set(
      script.category,
      (gapsByCategory.get(script.category) ?? 0) + verdict.gapCount
    );
  }

  const failures = verdicts.filter((v) => !v.passed);
  return {
    verdicts,
    passed: failures.length === 0,
    totalTurns,
    totalGaps,
    gapRate: totalTurns === 0 ? 0 : totalGaps / totalTurns,
    gapsByCategory: [...gapsByCategory.entries()]
      .map(([category, gaps]) => ({ category, gaps }))
      .sort((a, b) => b.gaps - a.gaps || (a.category < b.category ? -1 : 1)),
    failures,
  };
}

function judge(replayed: ReplayedScript, narrative: ScriptNarrative): ScriptVerdict {
  const { script, turns } = replayed;
  const frames = turns.map((t) => t.frame);

  const missing = narrative.requires.filter((r) => !frames.some((f) => frameSatisfies(f, r)));
  const violations: ScriptVerdict['violations'] = [];
  for (const behaviour of narrative.forbids) {
    for (const [i, f] of frames.entries()) {
      const detail = frameViolates(f, behaviour);
      if (detail) violations.push({ behaviour, turn: i + 1, detail });
    }
  }

  const gapFrames = frames.filter((f) => f.outcome === 'abstain' && isGapCode(f.reasonCode));

  return {
    externalId: script.externalId,
    label: script.label,
    category: script.category,
    narrative,
    actual: turns.map(
      (t) =>
        `t${t.index + 1} ${t.frame.outcome}/${t.frame.reasonCode} ` +
        `acts=[${t.frame.acts.join(',')}]` +
        (t.frame.retrieval.selectedArticleId ? ` via ${t.frame.retrieval.selectedArticleId}` : '')
    ),
    missing,
    violations,
    passed: missing.length === 0 && violations.length === 0,
    turnCount: turns.length,
    gapCount: gapFrames.length,
    gapReasonCodes: gapFrames.map((f) => f.reasonCode),
  };
}

/** Printable actual-vs-expected table. Emitted by the test on failure, and by the report. */
export function formatReport(report: CalibrationReport): string {
  const lines: string[] = [];
  lines.push('SCRIPT        CATEGORY               EXPECTED                       ACTUAL');
  for (const v of report.verdicts) {
    const expected =
      v.narrative.requires.join('+') +
      (v.narrative.forbids.length > 0 ? ` !${v.narrative.forbids.join('!')}` : '');
    lines.push(
      `${v.passed ? 'ok  ' : 'FAIL'} ${v.externalId}  ${v.category.padEnd(22)} ` +
        `${expected.padEnd(30)} ${v.actual.join(' | ')}`
    );
    for (const m of v.missing) lines.push(`       ↳ MISSING: ${m}`);
    for (const x of v.violations) {
      lines.push(`       ↳ FORBIDDEN (${x.behaviour}) on turn ${x.turn}: ${x.detail}`);
    }
  }
  lines.push('');
  lines.push(
    `turns=${report.totalTurns} gaps=${report.totalGaps} ` +
      `gapRate=${(report.gapRate * 100).toFixed(1)}%`
  );
  lines.push(
    `clusters: ${report.gapsByCategory.map((c) => `${c.category}=${c.gaps}`).join('  ')}`
  );
  lines.push(
    `★ international cluster is ${
      report.gapsByCategory[0]?.category === 'international_shipping' ? '' : 'NOT '
    }the largest`
  );
  lines.push(`designated substitute: ${SEED_IDS.outOfStock.alternativeProductId}`);
  return lines.join('\n');
}

export { SCRIPT_NARRATIVES };
