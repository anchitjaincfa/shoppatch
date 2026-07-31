/**
 * View-model derivations for the Patches surface.
 *
 * ── The one rule this module encodes ────────────────────────────────────────
 * There is no function here that takes shopper text and returns a FactValue. Evidence
 * derivations (`clusterRows`, `evidenceWindow`) and authorization derivations
 * (`emptyFactDraft`, `buildFactValue`) do not touch each other, and `emptyFactDraft` takes
 * only the template's accepted TYPES — never the cluster, never a GapEvent, never a quoted
 * question. The right-hand form is therefore structurally incapable of being prefilled from
 * the left-hand panel.
 *
 * Everything here is pure. Mutations go through `useWorkspace().actions`, never from here.
 */

import { formatFactValue } from '@/core/runtime/render';
import type {
  ApprovedCopy,
  ArticleTemplate,
  AuthoritativeProvenance,
  BrainVersion,
  CopyId,
  EvalRun,
  FactInput,
  FactKey,
  FactValue,
  GapCluster,
  GapEvent,
  Patch,
  PatchApproval,
  PatchStatus,
  PolicyTask,
  Provenance,
  ProvenanceSource,
  RenderNode,
  TemplateSlot,
} from '@/core/types';

// ═══════════════════════════ clusters ═══════════════════════════

export type ClusterFilter = 'open' | 'patched' | 'dismissed' | 'all';

export const CLUSTER_FILTERS: { value: ClusterFilter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'patched', label: 'Patched' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

export interface ClusterRow {
  cluster: GapCluster;
  /** Members actually present in the snapshot. */
  gaps: GapEvent[];
  count: number;
  firstSeen: string | null;
  lastSeen: string | null;
  /** Patches already drafted from this cluster, newest first. */
  patches: Patch[];
}

export function buildClusterRows(
  clusters: readonly GapCluster[],
  gapsFor: (id: GapCluster['id']) => GapEvent[],
  patches: readonly Patch[]
): ClusterRow[] {
  return clusters
    .map((cluster) => {
      const gaps = gapsFor(cluster.id);
      const window = evidenceWindow(gaps);
      return {
        cluster,
        gaps,
        // memberGapIds is the frozen membership; fall back to it if a gap row is absent.
        count: Math.max(cluster.memberGapIds.length, gaps.length),
        firstSeen: window.first,
        lastSeen: window.last,
        patches: patches
          .filter((p) => p.clusterId === cluster.id)
          .sort((a, b) => compare(b.createdAt, a.createdAt)),
      };
    })
    .sort((a, b) => b.count - a.count || compare(a.cluster.label, b.cluster.label));
}

export function evidenceWindow(gaps: readonly { createdAt: string }[]): {
  first: string | null;
  last: string | null;
} {
  if (gaps.length === 0) return { first: null, last: null };
  let first = gaps[0].createdAt;
  let last = gaps[0].createdAt;
  for (const g of gaps) {
    if (compare(g.createdAt, first) < 0) first = g.createdAt;
    if (compare(g.createdAt, last) > 0) last = g.createdAt;
  }
  return { first, last };
}

export function filterClusters(rows: ClusterRow[], filter: ClusterFilter): ClusterRow[] {
  return filter === 'all' ? rows : rows.filter((r) => r.cluster.status === filter);
}

// ═══════════════════════════ patch status ═══════════════════════════

export const PATCH_STATUS_LABEL: Record<PatchStatus, string> = {
  draft: 'Draft',
  awaiting_facts: 'Awaiting facts',
  ready_for_eval: 'Ready for tests',
  evaluated: 'Evaluated',
  approved: 'Approved',
  promoted: 'Promoted',
  rolled_back: 'Rolled back',
  conflicted: 'Conflicted',
  abandoned: 'Abandoned',
};

export type StatusTone = 'neutral' | 'accent' | 'ok' | 'danger' | 'warn' | 'outline';

export const PATCH_STATUS_TONE: Record<PatchStatus, StatusTone> = {
  draft: 'neutral',
  // Neutral, not warn. A patch waiting on a fact nobody can confirm is in a state the
  // product considers correct and is happy to leave it in; amber would ask the merchant
  // to make it go away, and the only fast way to do that is to invent the answer.
  awaiting_facts: 'neutral',
  ready_for_eval: 'accent',
  evaluated: 'accent',
  approved: 'ok',
  promoted: 'ok',
  rolled_back: 'neutral',
  conflicted: 'danger',
  abandoned: 'neutral',
};

/** The ordered stages the editor walks a merchant through. */
export type StageKey = 'authorize' | 'compile' | 'test' | 'approve';

export interface StageState {
  key: StageKey;
  label: string;
  done: boolean;
  blocked: boolean;
  detail: string;
}

export function stagesFor(
  patch: Patch,
  evalRun: EvalRun | null,
  approvedSigned: boolean
): StageState[] {
  const unknown = unknownFactKeys(patch);
  const compiled = patch.candidateVersionId !== null;
  const evalMatches =
    evalRun !== null && evalRun.patchId === patch.id && evalRun.patchRevision === patch.revision;
  const regressed = evalRun ? evalRun.summary.regressedScenarioIds.length : 0;

  return [
    {
      key: 'authorize',
      label: 'Authorize facts',
      done: unknown.length === 0,
      blocked: false,
      detail:
        unknown.length === 0
          ? `${patch.factInputs.length} of ${patch.factInputs.length} authorized`
          : `${unknown.length} still unknown — that is a complete outcome, not a failure`,
    },
    {
      key: 'compile',
      label: 'Compile candidate',
      done: compiled,
      blocked: unknown.length > 0,
      detail: compiled ? `candidate ${patch.candidateVersionId}` : 'no candidate version yet',
    },
    {
      key: 'test',
      label: 'Run tests',
      done: evalMatches && regressed === 0,
      blocked: !compiled || regressed > 0,
      detail: !evalMatches
        ? 'no eval run signs this revision'
        : regressed > 0
          ? `${regressed} regression${regressed === 1 ? '' : 's'} — promotion is blocked`
          : 'no regressions',
    },
    {
      key: 'approve',
      label: 'Approve',
      done: approvedSigned,
      blocked: !evalMatches || regressed > 0,
      detail: approvedSigned
        ? `signed at revision ${patch.revision}`
        : 'nobody has signed this exact content',
    },
  ];
}

/**
 * Does this run evaluate the patch AS IT IS NOW? `runEval` deliberately writes nothing back
 * to the patch, so "evaluated" is not a status to read — it is this equality.
 */
export function evalSignsRevision(patch: Patch, run: EvalRun | null): boolean {
  return run !== null && run.patchId === patch.id && run.patchRevision === patch.revision;
}

/**
 * The approval that signs the CURRENT state, using the same predicate as preflight check 11:
 * revision AND behaviour hash AND candidate AND its manifest hash AND the eval run AND its
 * summary hash. Anything weaker would let a stale signature look current on screen while the
 * store refuses the promotion — the worst possible split between what a merchant reads and
 * what the system will do.
 */
export function approvalSigningCurrentState(
  patch: Patch,
  candidate: BrainVersion | null,
  run: EvalRun | null,
  approvals: readonly PatchApproval[]
): PatchApproval | null {
  if (!candidate || !run) return null;
  return (
    approvals.find(
      (a) =>
        a.patchId === patch.id &&
        a.decision === 'approved' &&
        a.patchRevision === patch.revision &&
        a.behaviorHash === patch.behaviorHash &&
        a.candidateVersionId === candidate.id &&
        a.candidateManifestHash === candidate.manifestHash &&
        a.evalRunId === run.id &&
        a.evalSummaryHash === run.summaryHash
    ) ?? null
  );
}

/** Prior work this patch's current revision has already invalidated, for the staleness notice. */
export interface StaleWork {
  staleEval: EvalRun | null;
  staleApprovals: PatchApproval[];
  candidateStale: boolean;
}

export function staleWorkFor(
  patch: Patch,
  candidate: BrainVersion | null,
  run: EvalRun | null,
  approvals: readonly PatchApproval[]
): StaleWork {
  const compiledFrom = candidate?.compiledFromPatch ?? null;
  return {
    staleEval: run && !evalSignsRevision(patch, run) ? run : null,
    staleApprovals: approvals.filter(
      (a) => a.decision === 'approved' && a.patchRevision !== patch.revision
    ),
    candidateStale:
      candidate !== null &&
      (compiledFrom === null ||
        compiledFrom.patchId !== patch.id ||
        compiledFrom.patchRevision !== patch.revision),
  };
}

export function unknownFactKeys(patch: Patch): FactKey[] {
  return patch.factInputs.filter((i) => i.status === 'unknown').map((i) => i.key);
}

export function providedFactInputs(
  patch: Patch
): Extract<FactInput, { status: 'provided' }>[] {
  return patch.factInputs.filter(
    (i): i is Extract<FactInput, { status: 'provided' }> => i.status === 'provided'
  );
}

/** Slots of the patch's binding that resolve to this key, sorted. Display only. */
export function slotsForFactKey(patch: Patch, key: FactKey): TemplateSlot[] {
  const bindings = patch.proposedArticle.factBindings;
  return (Object.keys(bindings) as TemplateSlot[])
    .filter((slot) => bindings[slot] === key)
    .sort(compare);
}

/** The FactValue types the template will accept for a key, via the slots it is bound to. */
export function acceptedTypesForKey(
  patch: Patch,
  template: ArticleTemplate | null,
  key: FactKey
): FactValue['type'][] {
  if (!template) return [];
  const slots = slotsForFactKey(patch, key);
  const sets = slots
    .map((slot) => template.factSlots.find((s) => s.slot === slot)?.accepts ?? [])
    .filter((a) => a.length > 0);
  if (sets.length === 0) return [];
  // A key bound to several slots must satisfy every one of them.
  return sets.reduce((acc, next) => acc.filter((t) => next.includes(t)));
}

// ═══════════════════════════ the live preview ═══════════════════════════

export type PreviewSegment =
  | { id: string; kind: 'copy'; copyId: CopyId; text: string }
  | {
      id: string;
      kind: 'fact';
      slot: TemplateSlot;
      key: FactKey;
      text: string;
      provenance: AuthoritativeProvenance;
    }
  | { id: string; kind: 'unfilled'; slot: TemplateSlot; key: FactKey; text: string }
  | { id: string; kind: 'product'; slot: TemplateSlot; field: string; text: string };

export function placeholderFor(key: FactKey): string {
  return `⟨ ${String(key)} — not authorized yet ⟩`;
}

/**
 * Composes what the bot WOULD say, exactly the way the trusted renderer will: reviewed copy
 * blocks verbatim, plus values formatted from authorized facts. Unfilled slots become a
 * visible placeholder rather than silently disappearing — the sentence must obviously be an
 * assembly, never something anyone typed.
 */
export function composePreview(
  template: ArticleTemplate | null,
  copy: readonly ApprovedCopy[],
  patch: Patch
): PreviewSegment[] {
  if (!template) return [];
  const copyIndex = new Map<CopyId, ApprovedCopy>(copy.map((c) => [c.id, c]));
  const bindings = patch.proposedArticle.factBindings;
  const provided = new Map<FactKey, Extract<FactInput, { status: 'provided' }>>(
    providedFactInputs(patch).map((i) => [i.key, i])
  );

  return template.nodes.map((node: RenderNode, index) => {
    const id = `seg_${index}`;
    if (node.kind === 'copy') {
      const approved = copyIndex.get(node.copyId);
      return {
        id,
        kind: 'copy' as const,
        copyId: node.copyId,
        text: approved?.text ?? `⟨ missing reviewed copy ${String(node.copyId)} ⟩`,
      };
    }
    if (node.kind === 'fact') {
      const key = bindings[node.slot];
      const input = key ? provided.get(key) : undefined;
      if (key && input) {
        return {
          id,
          kind: 'fact' as const,
          slot: node.slot,
          key,
          text: formatFactValue(input.value),
          provenance: input.provenance,
        };
      }
      return {
        id,
        kind: 'unfilled' as const,
        slot: node.slot,
        key: key ?? (String(node.slot) as unknown as FactKey),
        text: placeholderFor(key ?? (String(node.slot) as unknown as FactKey)),
      };
    }
    return {
      id,
      kind: 'product' as const,
      slot: node.slot,
      field: node.field,
      text: `⟨ ${node.field} of the product chosen at answer time ⟩`,
    };
  });
}

export function previewText(segments: readonly PreviewSegment[]): string {
  return segments.map((s) => s.text).join('');
}

// ═══════════════════════════ fact drafts (the authorization form) ═══════════════════════════

export type ProvenanceKind = Provenance['kind'];

export const PROVENANCE_LABEL: Record<ProvenanceKind, string> = {
  commerce_record: 'Commerce record',
  approved_document: 'Approved document',
  merchant_attestation: 'Merchant attestation',
  unknown: 'I don’t know yet',
};

export const PROVENANCE_HELP: Record<ProvenanceKind, string> = {
  commerce_record: 'Derived from an order, fulfilment or catalog export already in the store.',
  approved_document: 'Stated in a document someone has reviewed and uploaded.',
  merchant_attestation: 'Nobody wrote it down; a named person is putting their name on it.',
  unknown: 'Opens a policy task. The bot keeps abstaining until somebody answers it.',
};

export const FACT_TYPE_LABEL: Record<FactValue['type'], string> = {
  countries: 'Destinations',
  window: 'Number of days',
  fee: 'Amount of money',
  duration: 'A range of days',
  boolean: 'Yes / no',
  text: 'Controlled short value',
};

/** Every field the structured editor can hold. No field accepts a rendered sentence. */
export interface FactDraft {
  type: FactValue['type'];
  included: string[];
  excluded: string[];
  windowDays: string;
  feeAmount: string;
  feeCurrency: string;
  feeFreeAboveEnabled: boolean;
  feeFreeAbove: string;
  durationMin: string;
  durationMax: string;
  boolean: boolean;
  text: string;
  provenanceKind: ProvenanceKind;
  sourceId: string;
  recordRef: string;
  documentRef: string;
  attestNote: string;
  attestedOn: string;
}

/**
 * A BLANK draft. Note the argument list: accepted types and nothing else. There is no
 * parameter through which cluster evidence, a quoted question or a prior shopper claim
 * could reach this form.
 */
export function emptyFactDraft(accepts: readonly FactValue['type'][]): FactDraft {
  return {
    type: accepts[0] ?? 'text',
    included: [],
    excluded: [],
    windowDays: '',
    feeAmount: '',
    feeCurrency: 'USD',
    feeFreeAboveEnabled: false,
    feeFreeAbove: '',
    durationMin: '',
    durationMax: '',
    boolean: true,
    text: '',
    provenanceKind: 'approved_document',
    sourceId: '',
    recordRef: '',
    documentRef: '',
    attestNote: '',
    attestedOn: '',
  };
}

/**
 * Re-opens an ALREADY AUTHORIZED input for editing. The only source of a value here is a
 * FactInput the merchant previously authorized through `actions.provideFact` — never
 * evidence.
 */
export function draftFromInput(
  input: Extract<FactInput, { status: 'provided' }>,
  accepts: readonly FactValue['type'][]
): FactDraft {
  const base = emptyFactDraft(accepts.length > 0 ? accepts : [input.value.type]);
  const draft: FactDraft = { ...base, type: input.value.type };
  const v = input.value;
  if (v.type === 'countries') {
    draft.included = [...v.included];
    draft.excluded = [...v.excluded];
  } else if (v.type === 'window') {
    draft.windowDays = String(v.days);
  } else if (v.type === 'fee') {
    draft.feeAmount = centsToInput(v.amountCents);
    draft.feeCurrency = v.currency;
    draft.feeFreeAboveEnabled = v.freeAboveCents !== undefined;
    draft.feeFreeAbove = v.freeAboveCents === undefined ? '' : centsToInput(v.freeAboveCents);
  } else if (v.type === 'duration') {
    draft.durationMin = String(v.minDays);
    draft.durationMax = String(v.maxDays);
  } else if (v.type === 'boolean') {
    draft.boolean = v.value;
  } else {
    draft.text = v.value;
  }

  const p = input.provenance;
  draft.provenanceKind = p.kind;
  if (p.kind === 'commerce_record') {
    draft.sourceId = String(p.sourceId);
    draft.recordRef = p.recordRef;
  } else if (p.kind === 'approved_document') {
    draft.sourceId = String(p.sourceId);
    draft.documentRef = p.documentRef;
  } else {
    draft.attestNote = p.note;
    draft.attestedOn = p.attestedAt.slice(0, 10);
  }
  return draft;
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

function parseMoney(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(Number(trimmed) * 100);
}

function parseCount(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return null;
  return Number(trimmed);
}

export const TEXT_VALUE_MAX = 220;

export type DraftErrors = Partial<Record<string, string>>;

export interface BuiltValue {
  value: FactValue;
}

/** Validates the structured form into a FactValue. Errors are per-field, never a blanket no. */
export function buildFactValue(draft: FactDraft): BuiltValue | { errors: DraftErrors } {
  const errors: DraftErrors = {};
  switch (draft.type) {
    case 'countries': {
      if (draft.included.length === 0 && draft.excluded.length === 0) {
        errors.included = 'Select at least one destination you do ship to, or one you exclude.';
        return { errors };
      }
      const overlap = draft.included.filter((c) => draft.excluded.includes(c));
      if (overlap.length > 0) {
        errors.excluded = `${overlap.join(', ')} cannot be both included and excluded.`;
        return { errors };
      }
      return {
        value: {
          type: 'countries',
          included: [...draft.included].sort(compare),
          excluded: [...draft.excluded].sort(compare),
        },
      };
    }
    case 'window': {
      const days = parseCount(draft.windowDays);
      if (days === null) {
        errors.windowDays = 'Enter a whole number of days.';
        return { errors };
      }
      return { value: { type: 'window', days } };
    }
    case 'fee': {
      const amountCents = parseMoney(draft.feeAmount);
      if (amountCents === null) {
        errors.feeAmount = 'Enter an amount like 12.50.';
        return { errors };
      }
      if (!draft.feeFreeAboveEnabled) {
        return { value: { type: 'fee', amountCents, currency: draft.feeCurrency } };
      }
      const freeAboveCents = parseMoney(draft.feeFreeAbove);
      if (freeAboveCents === null) {
        errors.feeFreeAbove = 'Enter a threshold like 75.00, or turn this off.';
        return { errors };
      }
      return {
        value: { type: 'fee', amountCents, currency: draft.feeCurrency, freeAboveCents },
      };
    }
    case 'duration': {
      const minDays = parseCount(draft.durationMin);
      const maxDays = parseCount(draft.durationMax);
      if (minDays === null) errors.durationMin = 'Enter a whole number of days.';
      if (maxDays === null) errors.durationMax = 'Enter a whole number of days.';
      if (minDays === null || maxDays === null) return { errors };
      if (minDays > maxDays) {
        errors.durationMax = 'The longest estimate cannot be shorter than the shortest.';
        return { errors };
      }
      return { value: { type: 'duration', minDays, maxDays } };
    }
    case 'boolean':
      return { value: { type: 'boolean', value: draft.boolean } };
    case 'text': {
      const value = draft.text.trim();
      if (value.length === 0) {
        errors.text = 'Enter the value this slot stands for.';
        return { errors };
      }
      if (value.length > TEXT_VALUE_MAX) {
        errors.text = `Keep this under ${TEXT_VALUE_MAX} characters — it is a value, not a paragraph.`;
        return { errors };
      }
      return { value: { type: 'text', value } };
    }
  }
}

export interface ProvenanceContext {
  actorId: string;
  /** Used only for `merchant_attestation.attestedAt` when no date is chosen. */
  nowIso: string;
}

export function buildProvenance(
  draft: FactDraft,
  ctx: ProvenanceContext
): { provenance: AuthoritativeProvenance } | { errors: DraftErrors } {
  const errors: DraftErrors = {};
  switch (draft.provenanceKind) {
    case 'commerce_record': {
      if (!draft.sourceId) errors.sourceId = 'Choose which commerce record this comes from.';
      if (!draft.recordRef.trim()) errors.recordRef = 'Name the row, export or query.';
      if (Object.keys(errors).length > 0) return { errors };
      return {
        provenance: {
          kind: 'commerce_record',
          sourceId: draft.sourceId as never,
          recordRef: draft.recordRef.trim(),
        },
      };
    }
    case 'approved_document': {
      if (!draft.sourceId) errors.sourceId = 'Choose which approved document this comes from.';
      if (!draft.documentRef.trim()) errors.documentRef = 'Name the section, page or clause.';
      if (Object.keys(errors).length > 0) return { errors };
      return {
        provenance: {
          kind: 'approved_document',
          sourceId: draft.sourceId as never,
          documentRef: draft.documentRef.trim(),
        },
      };
    }
    case 'merchant_attestation': {
      if (!draft.attestNote.trim()) {
        errors.attestNote = 'Say what you are attesting to and how you know.';
      }
      if (!draft.attestedOn) errors.attestedOn = 'Choose the date you are attesting on.';
      if (Object.keys(errors).length > 0) return { errors };
      return {
        provenance: {
          kind: 'merchant_attestation',
          attestedBy: ctx.actorId as never,
          attestedAt: `${draft.attestedOn}T00:00:00.000Z` as never,
          note: draft.attestNote.trim(),
        },
      };
    }
    case 'unknown':
      return { errors: { provenanceKind: 'Use the “I don’t know yet” action instead.' } };
  }
}

/** One-line, admin-facing description of where a value came from. */
export function describeSource(
  provenance: Provenance,
  sources: readonly ProvenanceSource[]
): string {
  switch (provenance.kind) {
    case 'commerce_record': {
      const src = sources.find((s) => s.id === provenance.sourceId);
      return `${src?.label ?? String(provenance.sourceId)} · ${provenance.recordRef}`;
    }
    case 'approved_document': {
      const src = sources.find((s) => s.id === provenance.sourceId);
      return `${src?.label ?? String(provenance.sourceId)} · ${provenance.documentRef}`;
    }
    case 'merchant_attestation':
      return `Attested by ${String(provenance.attestedBy)} on ${provenance.attestedAt.slice(0, 10)}${
        provenance.note ? ` — ${provenance.note}` : ''
      }`;
    case 'unknown':
      return 'Unknown — no authority behind this value';
  }
}

/** The effective-from a fact revision will carry once this patch compiles. */
export function effectiveFromLabel(provenance: Provenance): string {
  return provenance.kind === 'merchant_attestation'
    ? `attested ${provenance.attestedAt.slice(0, 10)}, effective when this patch compiles`
    : 'effective when this patch compiles';
}

// ═══════════════════════════ manifest projections (for DiffView) ═══════════════════════════

/**
 * A stable, line-oriented projection of the parts of a manifest a patch can change. Fed to
 * DiffView so "what changed" is a diff of DATA — never of a rendered sentence, because no
 * sentence is stored anywhere to diff.
 */
export function projectManifest(manifest: {
  articles: readonly { id: string; title: string; topic: string; templateId: string; factBindings: Record<string, string>; keywords: readonly string[] }[];
  facts: readonly { key: string; revision: number; value: FactValue }[];
}): string {
  const lines: string[] = ['# articles'];
  const articles = [...manifest.articles].sort((a, b) => compare(a.id, b.id));
  for (const a of articles) {
    lines.push(`article ${a.id}`);
    lines.push(`  title      ${a.title}`);
    lines.push(`  topic      ${a.topic}`);
    lines.push(`  template   ${a.templateId}`);
    lines.push(`  keywords   ${[...a.keywords].join(', ')}`);
    for (const slot of Object.keys(a.factBindings).sort(compare)) {
      lines.push(`  bind       ${slot} -> ${a.factBindings[slot]}`);
    }
  }
  lines.push('');
  lines.push('# facts');
  const facts = [...manifest.facts].sort(
    (a, b) => compare(a.key, b.key) || a.revision - b.revision
  );
  for (const f of facts) {
    lines.push(`fact ${f.key}@${f.revision}  ${formatFactValue(f.value)}`);
  }
  return lines.join('\n');
}

// ═══════════════════════════ preflight labels ═══════════════════════════

export const PREFLIGHT_LABEL: Record<string, string> = {
  generation_matches: 'The deployment has not moved since you loaded this page',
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
  embedded_products_intact: 'Every embedded price and stock snapshot still describes itself',
};

// ═══════════════════════════ policy tasks ═══════════════════════════

export type PolicyTaskFilter = PolicyTask['status'] | 'all';

export const POLICY_TASK_FILTERS: { value: PolicyTaskFilter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'answered', label: 'Answered' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

// ═══════════════════════════ formatting ═══════════════════════════

export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Locale-independent on purpose: identical output on every machine, like the renderer. */
export function shortDate(at: string | null): string {
  if (!at) return '—';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function shortDateTime(at: string | null): string {
  if (!at) return '—';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${shortDate(at)} ${hh}:${mm} UTC`;
}

export function truncateId(id: string, keep = 10): string {
  return id.length <= keep + 3 ? id : `${id.slice(0, keep)}…`;
}
