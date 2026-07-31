/**
 * The patch / version compiler.
 *
 * ── THE PROVENANCE RULE, as an API shape ─────────────────────────────────────
 * Read the exports below as a data-flow statement:
 *
 *   draft.ts     cluster + gaps + reviewed templates -> Patch with UNKNOWN fact inputs
 *   facts.ts     merchant value + AuthoritativeProvenance -> provided FactInput -> PolicyFact
 *   compile.ts   Patch + approved facts -> immutable, self-contained BrainVersion
 *   preflight.ts advisory preview of the store's transactional promotion checks
 *   diff.ts      base manifest vs candidate manifest -> renderable change list
 *
 * No exported function in this module takes shopper-authored text and returns a FactValue.
 * `draftPatchFromCluster` is the only entry point that reads shopper text at all, and the
 * only place it can put it is `PatchEvidence.quotedQuestion` — evidence of DEMAND. The
 * answer enters exclusively through `provideFact`, which demands an AuthoritativeProvenance
 * in the same call. `unknown` is a first-class outcome: `openPolicyTask` keeps the input
 * unknown, and the bot keeps abstaining — and `markFactUnknown` lets a merchant CHOOSE that
 * outcome after the fact, retracting a provided value and opening the task in one step.
 */

export {
  bindFactSlots,
  chooseTemplate,
  clusterTerms,
  collectEvidence,
  computePatchBehaviorHash,
  draftPatchFromCluster,
  requiredFactKeys,
  scoreTemplate,
  scoreTemplates,
  TEMPLATE_MATCH_WEIGHTS,
  type PatchTarget,
  type TemplateScore,
} from './draft';

export {
  factValueHash,
  markFactUnknown,
  materializeFacts,
  openPolicyTask,
  provideFact,
  providedInputs,
  retractFact,
  slotsForKey,
  unknownKeys,
  type OpenPolicyTaskResult,
} from './facts';

export {
  compileCandidate,
  deepFreeze,
  resolveApprovedFactAt,
  type CompileInput,
  type CompileResult,
} from './compile';

export {
  firstFailedCheck,
  previewPreflight,
  type PreviewPreflightInput,
} from './preflight';

export {
  describeFactValue,
  describeProvenance,
  diffManifests,
  type ArticleDiff,
  type BindingChange,
  type ChangeKind,
  type FactDiff,
  type FieldChange,
  type ManifestDiff,
  type ProductDiff,
} from './diff';
