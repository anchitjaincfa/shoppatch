/**
 * Fact provision — the merchant side of the provenance rule.
 *
 * This is the ONLY way a FactValue enters a patch, and every entry point here demands an
 * `AuthoritativeProvenance` alongside the value. Note what is NOT in this file's API: no
 * function takes a Message, a GapEvent, a quoted question, or any free string that a
 * shopper could have written. The inputs are (patch, key, structured value, provenance) —
 * a merchant command shape. There is no overload, no parser, no "extract from text" helper.
 *
 * Two outcomes are equally shippable:
 *   provideFact()    — the merchant knows the answer and can say where it comes from
 *   openPolicyTask() — the merchant does not know; the input stays 'unknown', a task is
 *                      opened, and the bot keeps abstaining. Nobody is pressured into
 *                      inventing an answer to finish a flow.
 *
 * `openPolicyTask` deliberately refuses an input that already has a provided value — a task
 * that silently discarded an attested answer would be a data-loss bug. But UNKNOWN is a
 * first-class outcome, and a merchant who has just realised their answer was wrong must be
 * able to CHOOSE it. `markFactUnknown()` is that one-call path: retract (if provided), then
 * open the task. It is the only composition of the two the app layer is allowed to need.
 *
 * Everything here is PURE: functions return new objects. Persisting them is the store's
 * job (planUpdatePatch bumps `revision` and recomputes `behaviorHash`, which is what
 * invalidates any prior approval or eval run).
 */

import { canonicalHash } from '@/core/hash';
import type { IdFactory } from '@/core/ids';
import { factId as makeFactId, iso, policyTaskId as makePolicyTaskId } from '@/core/ids';
import type {
  Actor,
  ActorId,
  ArticleTemplate,
  AuthoritativeProvenance,
  FactInput,
  FactKey,
  FactValue,
  OpErrorCode,
  OpResult,
  Patch,
  PolicyFact,
  PolicyTask,
  Provenance,
  TemplateSlot,
} from '@/core/types';
import { computePatchBehaviorHash } from './draft';

// ═══════════════════════════ helpers ═══════════════════════════

function fail<T>(code: OpErrorCode, message: string): OpResult<T> {
  return { ok: false, code, message };
}

function nowIso(clock: () => number) {
  return iso(new Date(clock()).toISOString());
}

/** Slots of the patch's article binding that resolve to this key. */
export function slotsForKey(patch: Patch, key: FactKey): TemplateSlot[] {
  const bindings = patch.proposedArticle.factBindings;
  return (Object.keys(bindings) as TemplateSlot[])
    .filter((slot) => bindings[slot] === key)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * An edit to fact inputs always invalidates prior approvals/eval runs (the store bumps the
 * revision, which no approval signs any more), so the status is recomputed honestly from
 * the inputs rather than left claiming a readiness the patch no longer has.
 */
function statusForInputs(inputs: readonly FactInput[]): Patch['status'] {
  return inputs.some((i) => i.status === 'unknown') ? 'awaiting_facts' : 'ready_for_eval';
}

function withInputs(patch: Patch, factInputs: FactInput[]): Patch {
  return {
    ...patch,
    factInputs,
    status: statusForInputs(factInputs),
    // Kept self-consistent locally; the store recomputes it identically on write.
    behaviorHash: computePatchBehaviorHash({
      proposedArticle: patch.proposedArticle,
      factInputs,
    }),
    // A content edit can never keep a candidate or an eval-run authorisation alive.
    candidateVersionId: null,
    approvedEvalRunId: null,
  };
}

// ═══════════════════════════ provide ═══════════════════════════

/**
 * Records a merchant-supplied value for one required fact key.
 *
 * Rejects — with a specific reason the UI can show — when:
 *  - the key is not one this patch requires (a value nobody asked for is not a fact)
 *  - the provenance is `unknown` (a value with no authority is meaningless: if you cannot
 *    say where it came from, the honest outcome is openPolicyTask, not a provided fact)
 *  - the value's `type` is not accepted by the template slot the key is bound to. Binding a
 *    `fee` into a slot that accepts only `window` must fail HERE, at patch time, not at
 *    render time in front of a shopper.
 *
 * @param template the reviewed template named by `patch.proposedArticle.templateId` — the
 *                 slot type contract lives there and nowhere else.
 */
export function provideFact(
  patch: Patch,
  key: FactKey,
  value: FactValue,
  provenance: Provenance,
  template: ArticleTemplate
): OpResult<Patch> {
  if (template.id !== patch.proposedArticle.templateId) {
    return fail(
      'invalid',
      `template ${template.id} is not the patch's template ${patch.proposedArticle.templateId}`
    );
  }

  // `unknown` provenance + a value is a meaningless combination: it asserts an answer while
  // asserting nobody stands behind it. The FactInput type already forbids it structurally;
  // this check exists so a caller holding a wider `Provenance` gets a real error instead of
  // an unchecked cast.
  if (provenance.kind === 'unknown') {
    return fail(
      'invalid',
      `fact '${key}' was given a value with 'unknown' provenance — a provided value must ` +
        `name its authority; use openPolicyTask() if the answer is not known`
    );
  }
  const authoritative: AuthoritativeProvenance = provenance;

  const index = patch.factInputs.findIndex((i) => i.key === key);
  if (index < 0) {
    return fail('not_found', `patch ${patch.id} does not require fact '${key}'`);
  }

  const slots = slotsForKey(patch, key);
  if (slots.length === 0) {
    return fail('invalid', `fact '${key}' is not bound to any slot of template ${template.id}`);
  }
  for (const slot of slots) {
    const spec = template.factSlots.find((s) => s.slot === slot);
    if (!spec) {
      return fail('invalid', `template ${template.id} has no fact slot '${slot}'`);
    }
    if (!spec.accepts.includes(value.type)) {
      return fail(
        'invalid',
        `slot '${slot}' accepts ${spec.accepts.join(' | ')}, but fact '${key}' is a '${value.type}'`
      );
    }
  }

  const next = patch.factInputs.slice();
  next[index] = { status: 'provided', key, value, provenance: authoritative };
  return { ok: true, value: withInputs(patch, next) };
}

/** Drops a provided value back to `unknown`. The honest reverse of provideFact. */
export function retractFact(patch: Patch, key: FactKey): OpResult<Patch> {
  const index = patch.factInputs.findIndex((i) => i.key === key);
  if (index < 0) return fail('not_found', `patch ${patch.id} does not require fact '${key}'`);
  const next = patch.factInputs.slice();
  next[index] = { status: 'unknown', key, policyTaskId: null };
  return { ok: true, value: withInputs(patch, next) };
}

// ═══════════════════════════ the unknown path ═══════════════════════════

export interface OpenPolicyTaskResult {
  patch: Patch;
  task: PolicyTask;
}

/**
 * The first-class UNKNOWN outcome. Opens a PolicyTask against the key, links it to the
 * still-unknown FactInput, and leaves the patch in 'awaiting_facts' so the bot goes on
 * abstaining. The task records DEMAND (which cluster/patch raised it) and deliberately
 * carries no proposed answer field — there is nowhere to write a guess.
 */
export function openPolicyTask(
  patch: Patch,
  key: FactKey,
  assignedTo: ActorId | null,
  clock: () => number,
  ids: IdFactory
): OpResult<OpenPolicyTaskResult> {
  const index = patch.factInputs.findIndex((i) => i.key === key);
  if (index < 0) {
    return fail('not_found', `patch ${patch.id} does not require fact '${key}'`);
  }
  const current = patch.factInputs[index];
  if (current.status === 'provided') {
    return fail(
      'invalid',
      `fact '${key}' already has a provided value; retract it before opening a policy task`
    );
  }

  const task: PolicyTask = {
    id: makePolicyTaskId(ids.next('ptk')),
    workspaceId: patch.workspaceId,
    factKey: key,
    raisedByClusterId: patch.clusterId,
    raisedByPatchId: patch.id,
    status: 'open',
    assignedTo,
    createdAt: nowIso(clock),
    resolvedFactId: null,
  };

  const next = patch.factInputs.slice();
  next[index] = { status: 'unknown', key, policyTaskId: task.id };
  return { ok: true, value: { patch: withInputs(patch, next), task } };
}

/**
 * The COMPLETE unknown path: works whether the input is currently unknown or provided.
 *
 * `openPolicyTask` refuses a provided input on purpose (see above), which left the UI's
 * "Withdraw — I don't know yet" control unable to do anything at all: there was no retract
 * action exposed anywhere above core, so the only reachable transition was one-way into a
 * provided value. This is the transition the merchant is actually offered, so it is one
 * function, applied atomically to the patch by the caller in a single `updatePatch`.
 *
 * Retracting first is what makes it safe: `retractFact` drops the value AND clears
 * `candidateVersionId` / `approvedEvalRunId`, so a candidate compiled from the withdrawn
 * answer cannot survive the withdrawal.
 *
 * @param existingTask an OPEN task already raised by this patch for this key, if any. Passed
 *        in rather than looked up because this module is pure and does no I/O. Reusing it
 *        keeps a merchant toggling provide/withdraw from minting a pile of duplicate tasks
 *        for one question; the returned `task` is then that same row, unchanged.
 */
export function markFactUnknown(
  patch: Patch,
  key: FactKey,
  assignedTo: ActorId | null,
  clock: () => number,
  ids: IdFactory,
  existingTask: PolicyTask | null = null
): OpResult<OpenPolicyTaskResult> {
  const index = patch.factInputs.findIndex((i) => i.key === key);
  if (index < 0) {
    return fail('not_found', `patch ${patch.id} does not require fact '${key}'`);
  }

  let base = patch;
  if (patch.factInputs[index].status === 'provided') {
    const retracted = retractFact(patch, key);
    if (!retracted.ok) return retracted;
    base = retracted.value;
  }

  const opened = openPolicyTask(base, key, assignedTo, clock, ids);
  if (!opened.ok) return opened;

  const reusable =
    existingTask &&
    existingTask.status === 'open' &&
    existingTask.factKey === key &&
    existingTask.raisedByPatchId === patch.id
      ? existingTask
      : null;
  if (!reusable) return opened;

  // Point the input at the task that already exists instead of the one just minted. The
  // behaviorHash is recomputed from the rewritten inputs, exactly as the store will do.
  const next = base.factInputs.slice();
  next[index] = { status: 'unknown', key, policyTaskId: reusable.id };
  return { ok: true, value: { patch: withInputs(base, next), task: reusable } };
}

/** Every key still unknown — i.e. what the merchant still owes before this patch can compile. */
export function unknownKeys(patch: Patch): FactKey[] {
  return patch.factInputs.filter((i) => i.status === 'unknown').map((i) => i.key);
}

export function providedInputs(patch: Patch): Extract<FactInput, { status: 'provided' }>[] {
  return patch.factInputs.filter(
    (i): i is Extract<FactInput, { status: 'provided' }> => i.status === 'provided'
  );
}

// ═══════════════════════════ materialisation ═══════════════════════════

/**
 * Turns PROVIDED fact inputs into new approved PolicyFact revisions, ready for
 * `insertFactRevision`. Unknown inputs are skipped — silently and correctly: an approved
 * fact structurally cannot carry `unknown` provenance (see PolicyFact in types.ts), and
 * this function never widens that. The only provenance it writes is the
 * AuthoritativeProvenance the merchant already attached at provideFact time.
 *
 * Revisions are (previous + 1) per key. `existingFacts` is the workspace's fact table; pass
 * it so revisions continue the key's history rather than colliding with it — the store
 * rejects a re-written (key, revision) as 'immutable', so getting this wrong is loud.
 *
 * Pure: emits rows, writes nothing.
 */
export function materializeFacts(
  patch: Patch,
  ids: IdFactory,
  clock: () => number,
  actor: Actor,
  existingFacts: readonly PolicyFact[] = []
): PolicyFact[] {
  const at = nowIso(clock);
  const out: PolicyFact[] = [];
  for (const input of providedInputs(patch)) {
    const previous = existingFacts.reduce(
      (max, f) => (f.key === input.key && f.revision > max ? f.revision : max),
      0
    );
    out.push({
      status: 'approved',
      id: makeFactId(ids.next('fct')),
      workspaceId: patch.workspaceId,
      key: input.key,
      revision: previous + 1,
      value: input.value,
      // AuthoritativeProvenance by type. 'unknown' is unrepresentable on this branch.
      provenance: input.provenance,
      valueHash: canonicalHash(input.value),
      effectiveFrom: at,
      effectiveTo: null,
      createdAt: at,
      createdBy: actor.id,
    });
  }
  return out;
}

/** The valueHash scope used for every fact this module emits: canonical JSON of the value. */
export function factValueHash(value: FactValue) {
  return canonicalHash(value);
}
