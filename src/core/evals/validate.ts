/**
 * SUITE VALIDATION — keeping the green board meaningful.
 *
 * The evaluator answers "did this scenario pass?". It cannot answer "was this scenario worth
 * asking?", and the difference matters: a scenario with no assertions PASSES, counts toward
 * `basePassCount`, and lands in `unchangedPassScenarioIds`. Enough of those and the board is
 * green because nothing was checked, which is a worse failure than a red board — it is a
 * confident one.
 *
 * So the defects caught here are all one family: an assertion, or a scenario, that CANNOT MEAN
 * what its author intended.
 *
 *   - a scenario that asserts nothing passes vacuously;
 *   - a scenario with no utterances produces no frames, so every assertion fails and it can
 *     never pass;
 *   - `must_mention_all([])` is vacuously satisfied by any output at all;
 *   - `must_not_contain([])` forbids nothing;
 *   - a value that normalizes to empty ('???', '   ') can never match under the frozen rule, so
 *     `must_mention_all` can never pass on it and `must_not_contain` is vacuously satisfied;
 *   - `{turn: n}` where n is outside the scenario's own utterance count is decidable STATICALLY
 *     and always fails at run time — far better to reject the suite than to ship a permanently
 *     red scenario nobody can fix without reading the runner;
 *   - a duplicate scenario id makes one of the two invisible, since the summary partitions over
 *     distinct ids.
 *
 * This is a lint, not a runtime gate: it returns problems rather than throwing, so a seed
 * validator can report all of them at once. An empty array means the suite is worth running.
 */

import type { Assertion, EvalSuiteVersion, Scenario, ScenarioId } from '@/core/types';
import { describeAssertion } from './assert';
import { normalizeText } from './normalize';

export type SuiteProblemCode =
  | 'no_assertions'
  | 'no_utterances'
  | 'empty_values'
  | 'unmatchable_value'
  | 'turn_scope_out_of_range'
  | 'duplicate_scenario_id'
  | 'empty_suite';

export interface SuiteProblem {
  code: SuiteProblemCode;
  /** null only for suite-level problems. */
  scenarioId: ScenarioId | null;
  /** Index into `Scenario.assertions`, or null when the problem is the scenario itself. */
  assertionIndex: number | null;
  message: string;
}

/**
 * Validate a frozen suite version. Returns every problem found, in suite order — never throws,
 * so one broken scenario does not hide the other nine.
 */
export function validateSuite(suiteVersion: EvalSuiteVersion): SuiteProblem[] {
  const problems: SuiteProblem[] = [];

  if (suiteVersion.scenarios.length === 0) {
    problems.push({
      code: 'empty_suite',
      scenarioId: null,
      assertionIndex: null,
      message: 'suite version contains no scenarios, so it can never evidence anything',
    });
  }

  const seen = new Set<ScenarioId>();
  for (const scenario of suiteVersion.scenarios) {
    if (seen.has(scenario.id)) {
      problems.push({
        code: 'duplicate_scenario_id',
        scenarioId: scenario.id,
        assertionIndex: null,
        message: `scenario id '${scenario.id}' appears more than once; the summary partitions over DISTINCT ids, so one of them would be invisible`,
      });
    }
    seen.add(scenario.id);
    problems.push(...validateScenario(scenario));
  }

  return problems;
}

/** True iff the suite is worth running. Stated once so callers do not re-derive it. */
export function isSuiteValid(suiteVersion: EvalSuiteVersion): boolean {
  return validateSuite(suiteVersion).length === 0;
}

export function validateScenario(scenario: Scenario): SuiteProblem[] {
  const problems: SuiteProblem[] = [];
  const at = (code: SuiteProblemCode, assertionIndex: number | null, message: string) =>
    problems.push({ code, scenarioId: scenario.id, assertionIndex, message });

  if (scenario.assertions.length === 0) {
    at(
      'no_assertions',
      null,
      `scenario '${scenario.name}' declares no assertions, so it passes vacuously and inflates the pass count without checking anything`
    );
  }

  if (scenario.shopperUtterances.length === 0) {
    at(
      'no_utterances',
      null,
      `scenario '${scenario.name}' has no shopper utterances, so it produces no turns and every assertion fails`
    );
  }

  scenario.assertions.forEach((scoped, index) => {
    const label = describeAssertion(scoped);

    if (typeof scoped.scope === 'object') {
      const turn = scoped.scope.turn;
      if (!Number.isInteger(turn) || turn < 0 || turn >= scenario.shopperUtterances.length) {
        at(
          'turn_scope_out_of_range',
          index,
          `${label} is scoped to turn ${turn}, but the scenario has ${scenario.shopperUtterances.length} utterance(s) (valid turns: 0..${
            scenario.shopperUtterances.length - 1
          }); this assertion can never pass`
        );
      }
    }

    problems.push(...validateValues(scenario, index, label, scoped.assertion));
  });

  return problems;
}

function validateValues(
  scenario: Scenario,
  index: number,
  label: string,
  assertion: Assertion
): SuiteProblem[] {
  if (assertion.kind !== 'must_mention_all' && assertion.kind !== 'must_not_contain') return [];

  const problems: SuiteProblem[] = [];
  if (assertion.values.length === 0) {
    problems.push({
      code: 'empty_values',
      scenarioId: scenario.id,
      assertionIndex: index,
      message:
        assertion.kind === 'must_mention_all'
          ? `${label} declares no values, so it is satisfied by any output at all`
          : `${label} declares no values, so it forbids nothing`,
    });
  }

  for (const value of assertion.values) {
    if (normalizeText(value).length > 0) continue;
    problems.push({
      code: 'unmatchable_value',
      scenarioId: scenario.id,
      assertionIndex: index,
      message: `${label} declares the value '${value}', which normalizes to the empty string under the frozen text rule and therefore can never match`,
    });
  }

  return problems;
}
