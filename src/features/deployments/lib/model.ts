/**
 * Pure view-model for the release console.
 *
 * Nothing here decides anything. It orders immutable rows, resolves ids to versions, and
 * translates the store's check names into sentences a merchant can read. Every predicate
 * that gates a real transition lives in `core/` and, authoritatively, inside the store's
 * promotion transaction — this file only describes what is already true.
 */

import type {
  BrainVersion,
  Deployment,
  DeploymentCommandKind,
  DeploymentTransition,
  EvalRun,
  Patch,
  PreflightCheck,
  VersionId,
} from '@/core/types';
import { humanizeCode } from '@/lib/workspace/format';
import { DEMO_ACTORS } from '@/lib/workspace/provider';

/**
 * Audit rows and deployment records store an ActorId, not a name. The roster is the seed's,
 * so an unknown id falls back to the id itself rather than to "Unknown" — a row whose actor
 * cannot be resolved should still say exactly who the store recorded.
 */
export function actorName(id: string): string {
  return DEMO_ACTORS.find((a) => String(a.id) === String(id))?.displayName ?? id;
}

// ═══════════════════════════ preflight vocabulary ═══════════════════════════

/**
 * The fourteen checks the store performs, in the store's own order, restated as plain
 * sentences. The KEYS must match `core/patches/preflight.ts` exactly — an unrecognised name
 * falls through to `humanizeCode`, so a check added upstream degrades to something readable
 * rather than disappearing from the list.
 */
export const PREFLIGHT_LABEL: Record<string, string> = {
  generation_matches: 'The deployment has not moved since this page read it',
  patch_exists: 'The patch still exists',
  primary_is_patch_base: 'What is live is what this patch was written against',
  candidate_exists: 'The compiled candidate version exists',
  candidate_belongs_to_bot: 'The candidate belongs to this workspace and bot',
  candidate_parent_is_base: 'The candidate descends from the patch base',
  candidate_manifest_hash_matches: 'The candidate manifest still hashes to its recorded value',
  candidate_compiled_from_current_patch_revision:
    'The candidate was compiled from this exact patch revision',
  eval_run_exists: 'The named test run exists',
  eval_run_matches_candidate: 'The test run evaluated this exact candidate',
  approval_signs_current_state: 'An approval signs this revision, content, candidate and run',
  no_regressed_scenarios: 'No scenario regressed',
  required_facts_available: 'Every embedded fact is still approved and unrevoked',
  embedded_products_intact: 'Every embedded price and stock snapshot matches its own hash',
};

export function preflightLabel(name: string): string {
  return PREFLIGHT_LABEL[name] ?? humanizeCode(name);
}

/** The check the operator has to act on: the first failure, in the store's evaluation order. */
export function firstFailure(checks: readonly PreflightCheck[]): PreflightCheck | null {
  return checks.find((c) => !c.passed) ?? null;
}

// ═══════════════════════════ version lineage ═══════════════════════════

export interface LineageNode {
  version: BrainVersion;
  /** Distance from the root of the parent chain. Drives the indent in the lineage graph. */
  depth: number;
  parent: BrainVersion | null;
  isLive: boolean;
  /** Attached to the deployment as a preview or canary candidate right now. */
  isCandidate: boolean;
  /** Has been the primary version at some point in the transition log. */
  wasLive: boolean;
  /** True for the last node rendered, which draws no connector below it. */
  isLast: boolean;
}

export function candidateVersionId(deployment: Deployment): VersionId | null {
  return deployment.posture.state === 'stable' ? null : deployment.posture.candidateVersionId;
}

/**
 * Every version that has ever been the primary pointer, according to the immutable
 * transition log plus whatever is live now. This is what "a prior version" means — a
 * rollback target is something that really was live, not merely something that compiled.
 */
export function everLiveVersionIds(
  deployment: Deployment,
  transitions: readonly DeploymentTransition[]
): Set<string> {
  const ids = new Set<string>([String(deployment.primaryVersionId)]);
  for (const t of transitions) {
    ids.add(String(t.fromPrimaryVersionId));
    ids.add(String(t.toPrimaryVersionId));
  }
  return ids;
}

/**
 * Newest first, the way a release log reads. Depth is computed over `parentVersionId`, so
 * the indent shows real ancestry rather than arrival order.
 */
export function buildLineage(
  versions: readonly BrainVersion[],
  deployment: Deployment,
  transitions: readonly DeploymentTransition[]
): LineageNode[] {
  const byId = new Map<string, BrainVersion>(versions.map((v) => [String(v.id), v]));
  const wasLive = everLiveVersionIds(deployment, transitions);
  const candidate = candidateVersionId(deployment);

  const depthOf = (v: BrainVersion): number => {
    let depth = 0;
    let cursor: BrainVersion | undefined = v;
    const seen = new Set<string>();
    while (cursor?.parentVersionId) {
      if (seen.has(String(cursor.id))) break; // defensive: a cycle cannot happen, but must not hang
      seen.add(String(cursor.id));
      const parent = byId.get(String(cursor.parentVersionId));
      if (!parent) break;
      depth += 1;
      cursor = parent;
    }
    return depth;
  };

  const ordered = [...versions].reverse();
  return ordered.map((version, i) => ({
    version,
    depth: depthOf(version),
    parent: version.parentVersionId ? (byId.get(String(version.parentVersionId)) ?? null) : null,
    isLive: version.id === deployment.primaryVersionId,
    isCandidate: candidate !== null && version.id === candidate,
    wasLive: wasLive.has(String(version.id)),
    isLast: i === ordered.length - 1,
  }));
}

export function versionById(
  versions: readonly BrainVersion[],
  id: VersionId | string | null
): BrainVersion | null {
  if (id === null) return null;
  return versions.find((v) => String(v.id) === String(id)) ?? null;
}

/** "v3 · shipping-international" style label, falling back to the id when a label is empty. */
export function versionLabel(version: BrainVersion | null): string {
  if (!version) return 'unknown version';
  return version.label.trim().length > 0 ? version.label : String(version.id);
}

// ═══════════════════════════ transitions ═══════════════════════════

export function transitionsNewestFirst(
  transitions: readonly DeploymentTransition[]
): DeploymentTransition[] {
  return [...transitions].reverse();
}

/** Whether a transition actually moved the primary pointer, or only changed the posture. */
export function movedPrimary(t: DeploymentTransition): boolean {
  return t.fromPrimaryVersionId !== t.toPrimaryVersionId;
}

export const POINTER_MOVING_COMMANDS: readonly DeploymentCommandKind[] = ['promote', 'rollback'];

// ═══════════════════════════ promotion candidates ═══════════════════════════

export interface PromotionSubject {
  patch: Patch;
  candidate: BrainVersion | null;
  /** The newest run for this patch, which is the run promotion will be asked to cite. */
  latestRun: EvalRun | null;
}

/**
 * Patches that have compiled something and have not already shipped. A patch with no
 * candidate is not a promotion subject at all — there is nothing to point at.
 */
export function promotionSubjects(
  patches: readonly Patch[],
  versions: readonly BrainVersion[],
  latestRunFor: (patch: Patch) => EvalRun | null
): PromotionSubject[] {
  return patches
    .filter((p) => p.candidateVersionId !== null && p.status !== 'promoted' && p.status !== 'abandoned')
    .map((patch) => ({
      patch,
      candidate: versionById(versions, patch.candidateVersionId),
      latestRun: latestRunFor(patch),
    }))
    .reverse();
}

// ═══════════════════════════ replay evidence ═══════════════════════════

/**
 * The newest run that judged a given version, on whichever side it appeared. Used for the
 * staged-candidate panel: with no shopper traffic there is no observed lift, so the only
 * honest evidence for a staged version is the replay of the frozen suite.
 */
export function newestRunForVersion(
  runs: readonly EvalRun[],
  versionId: VersionId | null
): { run: EvalRun; side: 'base' | 'candidate' } | null {
  if (versionId === null) return null;
  for (let i = runs.length - 1; i >= 0; i -= 1) {
    const run = runs[i];
    if (run.candidate && run.candidate.versionId === versionId) return { run, side: 'candidate' };
    if (run.base.versionId === versionId) return { run, side: 'base' };
  }
  return null;
}

export function passCountFor(entry: { run: EvalRun; side: 'base' | 'candidate' }): {
  passed: number;
  total: number;
} {
  const { run, side } = entry;
  return {
    passed: side === 'candidate' ? run.summary.candidatePassCount : run.summary.basePassCount,
    total: run.summary.totalScenarios,
  };
}

// ═══════════════════════════ canary options ═══════════════════════════

/** Basis points, so 250 is 2.5%. Offered as a closed list — a free-text bps field invites typos. */
export const CANARY_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '100', label: '1% (100 bps)' },
  { value: '250', label: '2.5% (250 bps)' },
  { value: '500', label: '5% (500 bps)' },
  { value: '1000', label: '10% (1,000 bps)' },
  { value: '2500', label: '25% (2,500 bps)' },
  { value: '5000', label: '50% (5,000 bps)' },
];
