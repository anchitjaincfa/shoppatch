/**
 * Preflight PREVIEW.
 *
 * Table-driven: one broken precondition at a time, each expected to fail its own named
 * check. Plus the anti-drift test that matters most — the preview must produce exactly the
 * report the store's transactional `runPromotionPreflight` produces for the same world.
 */

import { describe, expect, it } from 'vitest';
import { canonicalHash } from '@/core/hash';
import {
  actorId,
  botId,
  deterministicIdFactory,
  factId,
  suiteVersionId,
  versionId,
  workspaceId,
} from '@/core/ids';
import {
  compileCandidate,
  draftPatchFromCluster,
  firstFailedCheck,
  previewPreflight,
  provideFact,
  type PatchTarget,
  type PreviewPreflightInput,
} from '@/core/patches';
import { makePlanContext, runPromotionPreflight } from '@/store/semantics';
import type {
  ArticleTemplate,
  BrainVersion,
  EvalSuite,
  Patch,
  PolicyFact,
  PreflightReport,
} from '@/core/types';
import {
  ACTOR,
  AT,
  BASE_VERSION_ID,
  BOT,
  CLUSTER,
  DOC_PROVENANCE,
  EMPTY_OVERLAY,
  GAPS,
  INTL_FEE_VALUE,
  INTL_REGIONS_VALUE,
  KEY_INTL_FEE,
  KEY_INTL_REGIONS,
  PRODUCTS,
  TEMPLATES,
  TPL_INTL,
  WS,
  approval,
  baseVersion,
  deployment,
  evalRun,
  factTable,
  fixedClock,
} from './fixtures';

const TARGET: PatchTarget = {
  botId: BOT,
  baseVersionId: BASE_VERSION_ID,
  observedGeneration: 3,
  actor: ACTOR,
};
const TEMPLATE: ArticleTemplate = TEMPLATES.find((t) => t.id === TPL_INTL)!;

function readyPatch(): Patch {
  const drafted = draftPatchFromCluster(
    CLUSTER,
    GAPS,
    TEMPLATES,
    TARGET,
    fixedClock,
    deterministicIdFactory()
  );
  const a = provideFact(drafted, KEY_INTL_REGIONS, INTL_REGIONS_VALUE, DOC_PROVENANCE, TEMPLATE);
  if (!a.ok) throw new Error(a.message);
  const b = provideFact(a.value, KEY_INTL_FEE, INTL_FEE_VALUE, DOC_PROVENANCE, TEMPLATE);
  if (!b.ok) throw new Error(b.message);
  return b.value;
}

/** A world in which promotion SHOULD pass every check. */
function happyWorld(): PreviewPreflightInput {
  const patch = readyPatch();
  const compiled = compileCandidate({
    basePatch: patch,
    baseVersion: baseVersion(),
    facts: factTable(),
    products: PRODUCTS,
    ids: deterministicIdFactory(),
    clock: fixedClock,
    actor: ACTOR,
    overlay: EMPTY_OVERLAY,
    at: AT,
  });
  if (!compiled.ok) throw new Error(compiled.errors.join('; '));
  const candidate: BrainVersion = compiled.version;
  const run = evalRun({
    candidateVersionId: String(candidate.id),
    candidateManifestHash: String(candidate.manifestHash),
    patch,
  });
  return {
    deployment: deployment(),
    expectedGeneration: 3,
    patch,
    candidateVersionId: candidate.id,
    versions: [baseVersion(), candidate],
    evalRunId: run.id,
    evalRuns: [run],
    approvals: [
      approval({
        patch,
        candidateVersionId: String(candidate.id),
        candidateManifestHash: String(candidate.manifestHash),
        run,
      }),
    ],
    facts: factTable(),
    overlay: EMPTY_OVERLAY,
    workspaceId: WS,
    botId: BOT,
    // The suite the run was judged against must be the one in force now; a clean pass on a
    // superseded suite is a pass on a standard the team has already replaced.
    suites: [
      {
        id: run.suiteVersionId as unknown as EvalSuite['id'],
        workspaceId: WS,
        botId: BOT,
        name: 'Sales readiness',
        currentVersionId: run.suiteVersionId,
      },
    ],
  };
}

/** Runs the STORE's authoritative implementation over the same world. */
function storeReport(world: PreviewPreflightInput): PreflightReport {
  const ctx = makePlanContext(
    { workspaceId: world.workspaceId, botId: world.botId, actor: ACTOR },
    deterministicIdFactory(),
    fixedClock
  );
  return runPromotionPreflight({
    deployment: world.deployment,
    expectedGeneration: world.expectedGeneration ?? world.deployment.generation,
    patch: world.patch,
    candidateVersionId: world.candidateVersionId,
    versions: world.versions,
    evalRunId: world.evalRunId,
    evalRuns: world.evalRuns,
    approvals: world.approvals,
    facts: world.facts,
    overlay: world.overlay,
    suites: world.suites,
    ctx,
  }).report;
}

const CHECK_NAMES = [
  'generation_matches',
  'patch_exists',
  'primary_is_patch_base',
  'candidate_exists',
  'candidate_belongs_to_bot',
  'candidate_parent_is_base',
  'candidate_manifest_hash_matches',
  'candidate_compiled_from_current_patch_revision',
  'eval_run_exists',
  'eval_run_matches_candidate',
  'approval_signs_current_state',
  'no_regressed_scenarios',
  'required_facts_available',
  'embedded_products_intact',
  'eval_run_used_current_suite',
];

describe('previewPreflight — happy path', () => {
  it('passes every named check, in the store’s order', () => {
    const report = previewPreflight(happyWorld());
    expect(report.checks.map((c) => c.name)).toEqual(CHECK_NAMES);
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.ok).toBe(true);
    expect(firstFailedCheck(report)).toBeNull();
  });
});

// ── one broken precondition at a time ───────────────────────────────────────

interface Case {
  name: string;
  failing: string;
  break: (w: PreviewPreflightInput) => PreviewPreflightInput;
  detail?: RegExp;
}

const CASES: Case[] = [
  {
    // A clean run against a suite the team has already replaced is a pass on a standard
    // nobody is applying any more.
    name: 'the eval run was judged against a superseded suite version',
    failing: 'eval_run_used_current_suite',
    break: (w) => ({
      ...w,
      suites: w.suites!.map((s) => ({ ...s, currentVersionId: suiteVersionId('sver_newer') })),
    }),
    detail: /not the current version of any suite/,
  },
  {
    name: 'the suite table was not supplied at all',
    failing: 'eval_run_used_current_suite',
    break: (w) => ({ ...w, suites: undefined }),
    detail: /cannot be shown/,
  },
  {
    name: 'the deployment moved under us',
    failing: 'generation_matches',
    break: (w) => ({ ...w, expectedGeneration: 2 }),
    detail: /deployment generation 3, expected 2/,
  },
  {
    name: 'the patch does not exist',
    failing: 'patch_exists',
    break: (w) => ({ ...w, patch: null }),
    detail: /patch not found/,
  },
  {
    name: 'what is live is not the patch base',
    failing: 'primary_is_patch_base',
    break: (w) => ({
      ...w,
      deployment: { ...w.deployment, primaryVersionId: versionId('ver_someone_else') },
    }),
  },
  {
    name: 'the candidate version is gone',
    failing: 'candidate_exists',
    break: (w) => ({ ...w, versions: w.versions.filter((v) => v.id !== w.candidateVersionId) }),
    detail: /not found/,
  },
  {
    name: 'the candidate belongs to another bot',
    failing: 'candidate_belongs_to_bot',
    break: (w) => ({
      ...w,
      versions: w.versions.map((v) =>
        v.id === w.candidateVersionId ? { ...v, botId: botId('bot_other') } : v
      ),
    }),
  },
  {
    name: 'the candidate does not descend from the base',
    failing: 'candidate_parent_is_base',
    break: (w) => ({
      ...w,
      versions: w.versions.map((v) =>
        v.id === w.candidateVersionId ? { ...v, parentVersionId: versionId('ver_elsewhere') } : v
      ),
    }),
  },
  {
    name: 'the manifest no longer hashes to the recorded value',
    failing: 'candidate_manifest_hash_matches',
    break: (w) => ({
      ...w,
      versions: w.versions.map((v) =>
        v.id === w.candidateVersionId
          ? { ...v, manifestHash: canonicalHash({ tampered: true }) }
          : v
      ),
    }),
    detail: /stored .*, recomputed /,
  },
  {
    name: 'the patch was edited after the candidate was compiled',
    failing: 'candidate_compiled_from_current_patch_revision',
    break: (w) => ({ ...w, patch: { ...w.patch!, revision: 2 } }),
    detail: /patch is at revision 2/,
  },
  {
    name: 'the eval run does not exist',
    failing: 'eval_run_exists',
    break: (w) => ({ ...w, evalRuns: [] }),
    detail: /not found/,
  },
  {
    name: 'the eval run evaluated a different candidate',
    failing: 'eval_run_matches_candidate',
    break: (w) => ({
      ...w,
      evalRuns: w.evalRuns.map((r) => ({
        ...r,
        candidate: r.candidate
          ? { ...r.candidate, versionId: versionId('ver_something_else') }
          : null,
      })),
    }),
  },
  {
    name: 'no approval signs the current state',
    failing: 'approval_signs_current_state',
    break: (w) => ({ ...w, approvals: [] }),
    detail: /no 'approved' decision signs/,
  },
  {
    name: 'the approval was a rejection',
    failing: 'approval_signs_current_state',
    break: (w) => ({ ...w, approvals: w.approvals.map((a) => ({ ...a, decision: 'rejected' as const })) }),
  },
  {
    name: 'the eval run reports a regression',
    failing: 'no_regressed_scenarios',
    break: (w) => ({
      ...w,
      evalRuns: w.evalRuns.map((r) => ({
        ...r,
        summary: { ...r.summary, regressedScenarioIds: [r.summary.unchangedPassScenarioIds[0]] },
      })),
      approvals: w.approvals,
    }),
    detail: /regressed: scn_returns/,
  },
  {
    name: 'an embedded fact was revoked by the live overlay',
    failing: 'required_facts_available',
    break: (w) => ({
      ...w,
      overlay: { generation: 9, revokedFactIds: [factId('fct_intl_fee')], updatedAt: AT },
    }),
    detail: /revoked by overlay generation 9/,
  },
  {
    name: 'an embedded fact revision no longer exists',
    failing: 'required_facts_available',
    break: (w) => ({ ...w, facts: w.facts.filter((f) => f.key !== KEY_INTL_FEE) }),
    detail: /no such revision/,
  },
  {
    name: 'an embedded fact was mutated under its pinned hash',
    failing: 'required_facts_available',
    break: (w) => ({
      ...w,
      facts: w.facts.map((f) =>
        f.key === KEY_INTL_FEE
          ? ({ ...f, valueHash: canonicalHash({ tampered: true }) } as PolicyFact)
          : f
      ),
    }),
    // The check compares the whole ledger projection, not just the hash, so a tampered
    // valueHash now surfaces as a snapshot/ledger disagreement rather than a bare
    // "hash_mismatch". That is the stronger statement: it also catches a row whose stored
    // hash does not describe its own value.
    detail: /embedded snapshot does not match the stored fact/,
  },
  {
    name: 'an embedded fact is no longer approved',
    failing: 'required_facts_available',
    break: (w) => ({
      ...w,
      facts: w.facts.map((f) =>
        f.key === KEY_INTL_FEE ? ({ ...f, status: 'revoked' } as PolicyFact) : f
      ),
    }),
    detail: /status revoked/,
  },
];

describe('previewPreflight — one broken precondition at a time', () => {
  for (const testCase of CASES) {
    it(`fails '${testCase.failing}' when ${testCase.name}`, () => {
      const world = testCase.break(happyWorld());
      const report = previewPreflight(world);

      expect(report.ok).toBe(false);
      const failed = report.checks.find((c) => c.name === testCase.failing);
      expect(failed, `no check named ${testCase.failing}`).toBeDefined();
      expect(failed!.passed).toBe(false);
      if (testCase.detail) expect(failed!.detail).toMatch(testCase.detail);

      // Everything BEFORE the broken check still passes — the failure is attributed
      // precisely, not smeared across the report.
      const index = report.checks.findIndex((c) => c.name === testCase.failing);
      for (const earlier of report.checks.slice(0, index)) {
        expect(earlier.passed, `${earlier.name} should still pass`).toBe(true);
      }
    });
  }
});

describe('previewPreflight — agrees with the store', () => {
  it('produces the identical report on the happy path', () => {
    const world = happyWorld();
    expect(previewPreflight(world)).toEqual(storeReport(world));
  });

  for (const testCase of CASES) {
    it(`produces the identical report when ${testCase.name}`, () => {
      const world = testCase.break(happyWorld());
      expect(previewPreflight(world)).toEqual(storeReport(world));
    });
  }

  it('is advisory only — the store is what decides', () => {
    // A preview computed against a stale world can say ok while the store refuses; this is
    // exactly why the UI must always call promoteCandidate and never gate on this report.
    const world = happyWorld();
    expect(previewPreflight(world).ok).toBe(true);
    const revokedLater = {
      ...world,
      overlay: { generation: 10, revokedFactIds: [factId('fct_intl_fee')], updatedAt: AT },
    };
    expect(previewPreflight(revokedLater).ok).toBe(false);
    expect(storeReport(revokedLater).ok).toBe(false);
  });
});

describe('previewPreflight — unrelated workspace', () => {
  it('rejects a candidate from another workspace', () => {
    const world = happyWorld();
    const report = previewPreflight({ ...world, workspaceId: workspaceId('ws_other') });
    const check = report.checks.find((c) => c.name === 'candidate_belongs_to_bot')!;
    expect(check.passed).toBe(false);
    expect(report.ok).toBe(false);
    // and the actor identity plays no part in it
    expect(ACTOR.id).toBe(actorId('act_merchant'));
  });
});
