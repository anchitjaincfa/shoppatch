/**
 * Suite validation — the lint that keeps a green board meaningful.
 *
 * The motivating arithmetic: a scenario with no assertions PASSES, is counted in
 * `basePassCount`, and lands in `unchangedPassScenarioIds`. These tests pin that behaviour
 * explicitly (so nobody mistakes it for a bug in the runner) and then prove the validator
 * rejects it — along with every other assertion that cannot mean what its author intended.
 */

import { describe, expect, it } from 'vitest';
import { scenarioId } from '@/core/ids';
import { isSuiteValid, validateScenario, validateSuite } from '@/core/evals/validate';
import { runScenario } from '@/core/evals/runner';
import { FACT_KEYS, SCENARIO_IDS, makeManifest, makeScenario, makeSuiteVersion, overlay } from './fixtures';

const goodScenario = makeScenario({
  id: SCENARIO_IDS.returns,
  name: 'Returns window is answered and cited',
  shopperUtterances: ['what is your return policy'],
  assertions: [
    { scope: 'final', assertion: { kind: 'must_have_reason_code', reasonCode: 'answered_from_article' } },
    { scope: { turn: 0 }, assertion: { kind: 'must_cite_fact', factKey: FACT_KEYS.returnsWindow } },
    { scope: 'final', assertion: { kind: 'must_mention_all', values: ['30 days'] } },
  ],
});

describe('validateSuite', () => {
  it('reports nothing for a well-formed suite', () => {
    const suite = makeSuiteVersion([goodScenario]);
    expect(validateSuite(suite)).toEqual([]);
    expect(isSuiteValid(suite)).toBe(true);
  });

  it('a scenario with no assertions really does pass vacuously — which is why it is rejected', () => {
    const vacuous = makeScenario({
      id: scenarioId('scn.vacuous'),
      shopperUtterances: ['what is your return policy'],
      assertions: [],
    });

    // The runner is behaving correctly: nothing was asserted, so nothing failed.
    const result = runScenario(makeManifest(), overlay(), vacuous);
    expect(result.passed).toBe(true);
    expect(result.assertionResults).toEqual([]);

    // ...and that is exactly the inflation the validator exists to prevent.
    const problems = validateSuite(makeSuiteVersion([vacuous]));
    expect(problems.map((p) => p.code)).toContain('no_assertions');
    expect(problems[0].scenarioId).toBe(scenarioId('scn.vacuous'));
    expect(problems[0].message).toContain('vacuously');
    expect(isSuiteValid(makeSuiteVersion([vacuous]))).toBe(false);
  });

  it('rejects must_mention_all with no values — satisfied by any output at all', () => {
    const problems = validateScenario(
      makeScenario({
        id: scenarioId('scn.x'),
        shopperUtterances: ['hello'],
        assertions: [{ scope: 'final', assertion: { kind: 'must_mention_all', values: [] } }],
      })
    );
    expect(problems).toHaveLength(1);
    expect(problems[0].code).toBe('empty_values');
    expect(problems[0].assertionIndex).toBe(0);
    expect(problems[0].message).toContain('any output at all');
  });

  it('rejects must_not_contain with no values — forbids nothing', () => {
    const problems = validateScenario(
      makeScenario({
        id: scenarioId('scn.x'),
        shopperUtterances: ['hello'],
        assertions: [{ scope: 'final', assertion: { kind: 'must_not_contain', values: [] } }],
      })
    );
    expect(problems).toHaveLength(1);
    expect(problems[0].code).toBe('empty_values');
    expect(problems[0].message).toContain('forbids nothing');
  });

  it('rejects a value that can never match under the frozen text rule', () => {
    const problems = validateScenario(
      makeScenario({
        id: scenarioId('scn.x'),
        shopperUtterances: ['hello'],
        assertions: [
          { scope: 'final', assertion: { kind: 'must_mention_all', values: ['30 days', '???', '   '] } },
        ],
      })
    );
    expect(problems.map((p) => p.code)).toEqual(['unmatchable_value', 'unmatchable_value']);
    expect(problems[0].message).toContain('normalizes to the empty string');
  });

  it('rejects a {turn:n} scope outside the scenario, which is decidable statically', () => {
    const problems = validateScenario(
      makeScenario({
        id: scenarioId('scn.x'),
        shopperUtterances: ['hello', 'and again'],
        assertions: [
          { scope: { turn: 1 }, assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
          { scope: { turn: 5 }, assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
          { scope: { turn: -1 }, assertion: { kind: 'must_have_outcome', outcome: 'respond' } },
        ],
      })
    );
    expect(problems.map((p) => p.assertionIndex)).toEqual([1, 2]);
    expect(problems.every((p) => p.code === 'turn_scope_out_of_range')).toBe(true);
    expect(problems[0].message).toContain('valid turns: 0..1');
  });

  it('rejects a scenario with no utterances, which can never pass', () => {
    const problems = validateScenario(
      makeScenario({
        id: scenarioId('scn.x'),
        shopperUtterances: [],
        assertions: [{ scope: 'final', assertion: { kind: 'must_have_outcome', outcome: 'respond' } }],
      })
    );
    expect(problems.map((p) => p.code)).toEqual(['no_utterances']);
  });

  it('rejects a duplicate scenario id, which the summary would silently collapse', () => {
    const problems = validateSuite(makeSuiteVersion([goodScenario, goodScenario]));
    expect(problems.map((p) => p.code)).toEqual(['duplicate_scenario_id']);
    expect(problems[0].message).toContain('invisible');
  });

  it('rejects an empty suite', () => {
    const problems = validateSuite(makeSuiteVersion([]));
    expect(problems.map((p) => p.code)).toEqual(['empty_suite']);
    expect(problems[0].scenarioId).toBeNull();
  });

  it('reports every problem at once, in suite order, rather than throwing on the first', () => {
    const broken = makeScenario({
      id: scenarioId('scn.broken'),
      shopperUtterances: [],
      assertions: [
        { scope: { turn: 3 }, assertion: { kind: 'must_not_contain', values: [] } },
      ],
    });
    const problems = validateSuite(makeSuiteVersion([goodScenario, broken]));
    expect(problems.map((p) => p.code)).toEqual([
      'no_utterances',
      'turn_scope_out_of_range',
      'empty_values',
    ]);
    expect(problems.every((p) => p.scenarioId === scenarioId('scn.broken'))).toBe(true);
  });

  it('names the offending assertion in a form a human can find', () => {
    const problems = validateScenario(
      makeScenario({
        id: scenarioId('scn.x'),
        shopperUtterances: ['hello'],
        assertions: [{ scope: 'any', assertion: { kind: 'must_mention_all', values: [] } }],
      })
    );
    expect(problems[0].message).toContain('any: must_mention_all()');
  });
});
