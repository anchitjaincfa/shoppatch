/**
 * CLIENT-SIDE PREFLIGHT PREVIEW — ADVISORY ONLY.
 *
 * ⚠ THIS IS NOT PERMISSION. The authoritative promotion check is
 * `runPromotionPreflight` inside `planPromoteCandidate` in src/store/semantics.ts, which
 * runs INSIDE the same transaction as the generation compare-and-swap. That is the whole
 * point of the transactional design: a fact can be revoked, a patch edited, or the
 * deployment generation bumped between this preview and the actual promotion, and only the
 * store's version is evaluated against a consistent snapshot at the instant of the swap.
 *
 * So the UI may use this to show status, to explain what is missing, and to enable/disable
 * a button as a courtesy — but it must NEVER treat `ok: true` as authorisation, must always
 * call `promoteCandidate`, and must always render the report the store returns on failure
 * in preference to this one.
 *
 * The check NAMES, their ORDER, and their DETAIL STRINGS are deliberately identical to the
 * store's, so the preview and the real thing read as the same report to a merchant.
 * tests/core/patches/preflight.test.ts asserts that equality against the store's own
 * implementation, which is what stops the two drifting.
 */

import { canonicalHash } from '@/core/hash';
// Imported, not re-derived: two definitions of "does this snapshot match the ledger" is
// exactly the drift this advisory mirror exists to avoid. They live in core/ so that core
// never has to reach into the persistence layer to ask.
import { productContentHash, projectFactSnapshot } from '@/core/snapshots';
import type {
  BotId,
  BrainVersion,
  Deployment,
  EvalRun,
  EvalRunId,
  FactKey,
  Patch,
  PatchApproval,
  EvalSuite,
  PolicyFact,
  PreflightCheck,
  PreflightReport,
  RevocationOverlay,
  VersionId,
  WorkspaceId,
} from '@/core/types';

export interface PreviewPreflightInput {
  deployment: Deployment;
  /** What the UI would send as the CAS generation. Defaults to the deployment's current one. */
  expectedGeneration?: number;
  patch: Patch | null;
  candidateVersionId: VersionId;
  versions: readonly BrainVersion[];
  evalRunId: EvalRunId;
  evalRuns: readonly EvalRun[];
  approvals: readonly PatchApproval[];
  facts: readonly PolicyFact[];
  overlay: RevocationOverlay;
  workspaceId: WorkspaceId;
  botId: BotId;
  /**
   * The workspace's suites, so `eval_run_used_current_suite` can be decided. Optional in
   * shape only — omitting it FAILS the check rather than skipping it, exactly as the store
   * does, because "we could not tell whether the gate was current" is not a reason to
   * promote.
   */
  suites?: readonly EvalSuite[];
}

const NOT_EVALUATED = 'not evaluated — an earlier check failed';

function check(name: string, passed: boolean, detail: string): PreflightCheck {
  return { name, passed, detail };
}

function findFactRow(
  facts: readonly PolicyFact[],
  key: FactKey,
  revision: number
): PolicyFact | null {
  return facts.find((f) => f.key === key && f.revision === revision) ?? null;
}

/**
 * The same thirteen named checks the store performs, in the same order:
 *
 *   generation_matches, patch_exists, primary_is_patch_base, candidate_exists,
 *   candidate_belongs_to_bot, candidate_parent_is_base, candidate_manifest_hash_matches,
 *   candidate_compiled_from_current_patch_revision, eval_run_exists,
 *   eval_run_matches_candidate, approval_signs_current_state, no_regressed_scenarios,
 *   required_facts_available
 */
export function previewPreflight(input: PreviewPreflightInput): PreflightReport {
  const checks: PreflightCheck[] = [];
  const push = (c: PreflightCheck) => checks.push(c);
  const skip = (name: string) => push(check(name, false, NOT_EVALUATED));

  const expectedGeneration = input.expectedGeneration ?? input.deployment.generation;

  // 1. the deployment has not moved under us since the UI last read it.
  push(
    check(
      'generation_matches',
      input.deployment.generation === expectedGeneration,
      `deployment generation ${input.deployment.generation}, expected ${expectedGeneration}`
    )
  );

  // 2. the patch exists.
  const patch = input.patch;
  push(check('patch_exists', patch !== null, patch ? `patch ${patch.id} found` : 'patch not found'));

  // 3. what is live is what the patch was written against.
  if (patch) {
    push(
      check(
        'primary_is_patch_base',
        input.deployment.primaryVersionId === patch.baseVersionId,
        `primary ${input.deployment.primaryVersionId}, patch base ${patch.baseVersionId}`
      )
    );
  } else {
    skip('primary_is_patch_base');
  }

  // 4/5. the candidate exists and belongs to this workspace + bot.
  const candidate = input.versions.find((v) => v.id === input.candidateVersionId) ?? null;
  if (!candidate) {
    push(check('candidate_exists', false, `version ${input.candidateVersionId} not found`));
    skip('candidate_belongs_to_bot');
  } else {
    const belongs = candidate.workspaceId === input.workspaceId && candidate.botId === input.botId;
    push(check('candidate_exists', true, `version ${input.candidateVersionId} found`));
    push(
      check(
        'candidate_belongs_to_bot',
        belongs,
        belongs
          ? 'candidate belongs to this workspace and bot'
          : `candidate belongs to workspace ${candidate.workspaceId} / bot ${candidate.botId}`
      )
    );
  }

  // 6. the candidate descends from the patch base.
  if (candidate && patch) {
    push(
      check(
        'candidate_parent_is_base',
        candidate.parentVersionId === patch.baseVersionId,
        `candidate parent ${candidate.parentVersionId}, patch base ${patch.baseVersionId}`
      )
    );
  } else {
    skip('candidate_parent_is_base');
  }

  // 7. the manifest still hashes to the recorded value.
  if (candidate) {
    const recomputed = canonicalHash(candidate.manifest);
    const hashOk = recomputed === candidate.manifestHash;
    push(
      check(
        'candidate_manifest_hash_matches',
        hashOk,
        hashOk ? candidate.manifestHash : `stored ${candidate.manifestHash}, recomputed ${recomputed}`
      )
    );
  } else {
    skip('candidate_manifest_hash_matches');
  }

  // 8. compiled from the patch's CURRENT revision — any later edit invalidates it.
  if (candidate && patch) {
    const cf = candidate.compiledFromPatch;
    push(
      check(
        'candidate_compiled_from_current_patch_revision',
        cf !== null && cf.patchId === patch.id && cf.patchRevision === patch.revision,
        cf === null
          ? 'candidate was not compiled from a patch'
          : `compiled from patch ${cf.patchId} revision ${cf.patchRevision}, patch is at revision ${patch.revision}`
      )
    );
  } else {
    skip('candidate_compiled_from_current_patch_revision');
  }

  // 9/10. the named eval run exists and actually evaluated THIS candidate.
  const evalRun = input.evalRuns.find((r) => r.id === input.evalRunId) ?? null;
  push(
    check(
      'eval_run_exists',
      evalRun !== null,
      evalRun ? `eval run ${evalRun.id} found` : `eval run ${input.evalRunId} not found`
    )
  );
  if (evalRun && candidate) {
    push(
      check(
        'eval_run_matches_candidate',
        evalRun.candidate !== null &&
          evalRun.candidate.versionId === candidate.id &&
          evalRun.candidate.manifestHash === candidate.manifestHash,
        evalRun.candidate === null
          ? 'eval run has no candidate variant'
          : `eval run candidate ${evalRun.candidate.versionId}, promoting ${candidate.id}`
      )
    );
  } else {
    skip('eval_run_matches_candidate');
  }

  // 11. an approval that signs revision AND behaviour AND candidate AND manifest AND the
  //     eval run AND its summary — restoring identical content cannot resurrect a stale one.
  if (patch && candidate && evalRun) {
    const signing = input.approvals.filter(
      (a) =>
        a.patchId === patch.id &&
        a.decision === 'approved' &&
        a.patchRevision === patch.revision &&
        a.behaviorHash === patch.behaviorHash &&
        a.candidateVersionId === candidate.id &&
        a.candidateManifestHash === candidate.manifestHash &&
        a.evalRunId === evalRun.id &&
        a.evalSummaryHash === evalRun.summaryHash
    );
    push(
      check(
        'approval_signs_current_state',
        signing.length > 0,
        signing.length > 0
          ? `approval ${signing[0].id} signs patch revision ${patch.revision}`
          : `no 'approved' decision signs patch revision ${patch.revision}, behaviorHash ${patch.behaviorHash}, candidate ${candidate.id} and eval run ${evalRun.id}`
      )
    );
  } else {
    skip('approval_signs_current_state');
  }

  // 12. regressions are a hard block — not a warning, not overridable.
  if (evalRun) {
    const regressed = evalRun.summary.regressedScenarioIds;
    push(
      check(
        'no_regressed_scenarios',
        regressed.length === 0,
        regressed.length === 0 ? 'no regressions' : `regressed: ${regressed.join(', ')}`
      )
    );
  } else {
    skip('no_regressed_scenarios');
  }

  // 13. every embedded FactSnapshot is still approved and not revoked by the live overlay.
  //     PREVIEW ONLY: the store re-runs this inside the promotion transaction, which is the
  //     only place the answer cannot be raced by a concurrent revocation.
  if (candidate) {
    const revoked = new Set<string>(input.overlay.revokedFactIds);
    const problems: string[] = [];
    for (const snap of candidate.manifest.facts) {
      const row = findFactRow(input.facts, snap.key, snap.revision);
      if (!row) {
        problems.push(`${snap.key}@${snap.revision}: no such revision`);
        continue;
      }
      if (row.status === 'draft' || row.status === 'revoked') {
        problems.push(`${snap.key}@${snap.revision}: status ${row.status}`);
        continue;
      }
      // Whole-projection equality, not just the hash. Comparing hashes alone lets a row
      // whose stored valueHash does not describe its own value launder a snapshot that
      // says something the merchant never authorized.
      const expected = projectFactSnapshot(row);
      if (!expected || canonicalHash(expected) !== canonicalHash(snap)) {
        problems.push(
          `${snap.key}@${snap.revision}: embedded snapshot does not match the stored fact`
        );
        continue;
      }
      if (revoked.has(row.id) || revoked.has(snap.factId)) {
        problems.push(
          `${snap.key}@${snap.revision}: revoked by overlay generation ${input.overlay.generation}`
        );
      }
    }
    push(
      check(
        'required_facts_available',
        problems.length === 0,
        problems.length === 0
          ? `${candidate.manifest.facts.length} embedded fact snapshot(s) match the fact ledger`
          : problems.join('; ')
      )
    );
  } else {
    skip('required_facts_available');
  }

  // 14. price and stock are commerce CLAIMS shown to a shopper, so their pinned hashes get
  //     the same treatment as facts. There is no product ledger to compare against —
  //     products live only inside manifests — so the check is that each snapshot describes
  //     itself, which is what stops a price or stock quantity changing under an unchanged
  //     revision and still reaching a customer.
  if (candidate) {
    const broken = candidate.manifest.products
      .filter((p) => productContentHash(p) !== p.contentHash)
      .map((p) => `${p.sku}@${p.revision}`);
    push(
      check(
        'embedded_products_intact',
        broken.length === 0,
        broken.length === 0
          ? `${candidate.manifest.products.length} embedded product snapshot(s) hash to their contentHash`
          : `contentHash does not describe the snapshot: ${broken.join(', ')}`
      )
    );
  } else {
    skip('embedded_products_intact');
  }

  // 15. the run must have been judged against the suite in force TODAY. A clean run against
  //     a superseded suite is a pass on a standard the team has already replaced.
  if (evalRun) {
    const suites = input.suites;
    if (!suites) {
      push(
        check(
          'eval_run_used_current_suite',
          false,
          'the suite table was not supplied, so it cannot be shown that the eval run used the current suite version'
        )
      );
    } else {
      const suite = suites.find((s) => s.currentVersionId === evalRun.suiteVersionId) ?? null;
      const current = suites.map((s) => `${s.id}→${s.currentVersionId}`).join(', ');
      push(
        check(
          'eval_run_used_current_suite',
          suite !== null,
          suite !== null
            ? `eval run used suite version ${evalRun.suiteVersionId}, which is current for suite ${suite.id}`
            : `eval run used suite version ${evalRun.suiteVersionId}, which is not the current version of any suite (current: ${current || 'no suite published'})`
        )
      );
    }
  } else {
    skip('eval_run_used_current_suite');
  }

  return { ok: checks.every((c) => c.passed), checks };
}

/** Convenience for the UI: the first failing check, or null. Never a permission decision. */
export function firstFailedCheck(report: PreflightReport): PreflightCheck | null {
  return report.checks.find((c) => !c.passed) ?? null;
}
