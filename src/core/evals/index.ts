/**
 * ShopPatch evaluation harness — public surface.
 *
 * The trust layer. Nothing reaches a live bot without passing through here, and every verdict
 * is a deterministic, structural predicate over a DecisionFrame — there is no model in this
 * module, by design. See ./assert for why an LLM judge would be circular, ./normalize for the
 * frozen text rule, ./runner for the blocking arithmetic and ./diff for the comparison
 * view-model.
 */

export {
  containsAllTerms,
  containsAnyTerm,
  containsTerm,
  matchingTerms,
  missingTerms,
  normalizeText,
  normalizedPhrase,
} from './normalize';

export {
  describeAssertion,
  describeAssertionBody,
  evaluateAssertion,
  evaluateAssertions,
  type AssertionContext,
} from './assert';

export {
  computeSummaryHash,
  isPromotable,
  runEval,
  runScenario,
  summarizeResults,
  type EvalVariantInput,
  type RunEvalInput,
  type RunScenarioOptions,
} from './runner';

export {
  isSuiteValid,
  validateScenario,
  validateSuite,
  type SuiteProblem,
  type SuiteProblemCode,
} from './validate';

export {
  buildEvalDiff,
  type AssertionDiff,
  type ChangeKind,
  type EvalDiff,
  type ScenarioDiff,
  type TurnDiff,
  type TurnView,
} from './diff';
