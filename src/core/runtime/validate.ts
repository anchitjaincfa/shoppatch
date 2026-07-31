/**
 * Manifest validation — the structural preconditions the trusted renderer relies on.
 *
 * The renderer's guarantee is "no arbitrary text reaches a shopper". That holds only if the
 * manifest it is handed is internally consistent: ids unique (a duplicate makes a lookup Map
 * last-wins, so behaviour would depend on array order), every referenced copy/template/product
 * present, every rendered fact slot declared AND bound, and every binding of the declared type.
 *
 * This is exported because three callers want it and must agree: the version compiler (refuse
 * to compile), the store (refuse to promote), and the runtime itself (refuse to answer). The
 * runtime treats an `error` as disqualifying and abstains on every turn — a bot whose knowledge
 * base is malformed has nothing trustworthy to say, and saying so is a supported outcome.
 *
 * `warning` marks a defect that disables one article, playbook or product rather than the brain:
 * those degrade to an abstention on the affected question only, which the runtime already does
 * — every turn is independent, and a turn that cannot be rendered honestly abstains.
 *
 * Only two classes are brain-wide `error`s, because they corrupt behaviour everywhere rather
 * than on one question: DUPLICATE IDS (every Map lookup becomes last-wins, so answers start
 * depending on array order) and an INVALID RETRIEVAL CONFIG (the thresholds that decide when to
 * answer at all stop meaning anything). A compiler is free to refuse to promote on any issue;
 * the runtime only refuses to run on these.
 */

import type { BrainManifest, FactValue } from '@/core/types';
import { compareIds } from './retrieval';
import { isValueHashConsistent, requiredFactSlots, selectSnapshot } from './facts';
import { isProductContentHashConsistent } from './products';
import { screenProductText, SKU_PATTERN, MAX_RENDERABLE_TEXT_LENGTH } from './claims';

export type ManifestIssueCode =
  | 'duplicate_id'
  | 'unknown_reference'
  | 'undeclared_slot'
  | 'unused_slot'
  | 'unbound_slot'
  | 'type_mismatch'
  | 'invalid_config'
  | 'unresolvable_binding'
  | 'integrity'
  | 'unsafe_display_text';

export interface ManifestIssue {
  code: ManifestIssueCode;
  /** 'error' disqualifies the whole manifest; 'warning' disables one article or product. */
  severity: 'error' | 'warning';
  /** Where the problem is, in ids — enough to fix it without reading the validator. */
  where: string;
  detail: string;
}

export function validateManifest(manifest: BrainManifest): ManifestIssue[] {
  const issues: ManifestIssue[] = [];
  const add = (
    code: ManifestIssueCode,
    severity: ManifestIssue['severity'],
    where: string,
    detail: string
  ) => issues.push({ code, severity, where, detail });

  // ── unique ids ──
  // A duplicate makes every Map-based lookup depend on manifest order, which would quietly
  // break both determinism and corpus-order independence.
  duplicates(manifest.copy.map((c) => String(c.id))).forEach((id) =>
    add('duplicate_id', 'error', id, 'duplicate CopyId in the approved copy registry')
  );
  duplicates(manifest.templates.map((t) => String(t.id))).forEach((id) =>
    add('duplicate_id', 'error', id, 'duplicate TemplateId')
  );
  duplicates(manifest.articles.map((a) => String(a.id))).forEach((id) =>
    add('duplicate_id', 'error', id, 'duplicate ArticleId')
  );
  duplicates(manifest.products.map((p) => String(p.id))).forEach((id) =>
    add('duplicate_id', 'error', id, 'duplicate ProductId')
  );
  duplicates(manifest.playbooks.map((p) => String(p.id))).forEach((id) =>
    add('duplicate_id', 'error', id, 'duplicate PlaybookId')
  );
  duplicates(manifest.facts.map((f) => `${String(f.key)}@${f.revision}`)).forEach((k) =>
    add('duplicate_id', 'error', k, 'two FactSnapshots share a (key, revision)')
  );

  const copyIds = new Set(manifest.copy.map((c) => String(c.id)));

  // ── templates ──
  for (const template of manifest.templates) {
    const declaredFactSlots = new Set(template.factSlots.map((s) => String(s.slot)));
    const declaredProductSlots = new Set(template.productSlots.map((s) => String(s)));
    const usedFactSlots = new Set<string>();
    const usedProductSlots = new Set<string>();

    for (const node of template.nodes) {
      if (node.kind === 'copy') {
        if (!copyIds.has(String(node.copyId))) {
          add(
            'unknown_reference',
            'warning',
            String(template.id),
            `copy node references CopyId '${node.copyId}', which is not in the registry`
          );
        }
      } else if (node.kind === 'fact') {
        usedFactSlots.add(String(node.slot));
        if (!declaredFactSlots.has(String(node.slot))) {
          add(
            'undeclared_slot',
            'warning',
            String(template.id),
            `renders fact slot '${node.slot}', which is not declared in factSlots`
          );
        }
      } else {
        usedProductSlots.add(String(node.slot));
        if (!declaredProductSlots.has(String(node.slot))) {
          add(
            'undeclared_slot',
            'warning',
            String(template.id),
            `renders product slot '${node.slot}', which is not declared in productSlots`
          );
        }
      }
    }

    for (const slot of [...declaredFactSlots].sort(compareIds)) {
      if (!usedFactSlots.has(slot)) {
        add(
          'unused_slot',
          'warning',
          String(template.id),
          `declares fact slot '${slot}' but never renders it`
        );
      }
    }
    for (const slot of [...declaredProductSlots].sort(compareIds)) {
      if (!usedProductSlots.has(slot)) {
        add(
          'unused_slot',
          'warning',
          String(template.id),
          `declares product slot '${slot}' but never renders it`
        );
      }
    }
  }

  // ── articles ──
  for (const article of manifest.articles) {
    const template = manifest.templates.find((t) => t.id === article.templateId);
    if (!template) {
      add(
        'unknown_reference',
        'warning',
        String(article.id),
        `references TemplateId '${article.templateId}', which does not exist`
      );
      continue;
    }

    const required = requiredFactSlots(template);
    const requiredSlots = new Set(required.map((r) => String(r.slot)));

    for (const { slot, accepts } of required) {
      const key = article.factBindings[slot];
      if (key === undefined) {
        add(
          'unbound_slot',
          'warning',
          String(article.id),
          `does not bind fact slot '${slot}' required by template '${template.id}'`
        );
        continue;
      }
      const snapshot = selectSnapshot(manifest, key);
      if (!snapshot) {
        // Legitimate mid-flight state: the merchant owes a fact. The article abstains.
        add(
          'unresolvable_binding',
          'warning',
          String(article.id),
          `binds '${slot}' to FactKey '${key}', which has no snapshot in this manifest`
        );
        continue;
      }
      if (accepts.length > 0 && !accepts.includes(snapshot.value.type)) {
        add(
          'type_mismatch',
          'warning',
          String(article.id),
          `binds '${slot}' to '${key}' of type '${snapshot.value.type}', but the slot accepts ${formatTypes(accepts)}`
        );
      }
      if (!isValueHashConsistent(snapshot)) {
        add(
          'integrity',
          'warning',
          String(snapshot.factId),
          'pinned valueHash does not describe the snapshot value'
        );
      }
    }

    for (const slot of Object.keys(article.factBindings).sort(compareIds)) {
      if (!requiredSlots.has(slot)) {
        add(
          'unknown_reference',
          'warning',
          String(article.id),
          `binds fact slot '${slot}', which template '${template.id}' neither declares nor renders`
        );
      }
    }
  }

  // ── products ──
  for (const product of manifest.products) {
    if (!isProductContentHashConsistent(product)) {
      add(
        'integrity',
        'warning',
        String(product.id),
        'pinned contentHash does not describe the snapshot — price, stock, title or sku may have changed under a fixed revision'
      );
    }
    const claim = screenProductText(product.title);
    if (claim !== null) {
      add(
        'unsafe_display_text',
        'warning',
        String(product.id),
        `title makes a '${claim}' commitment, which a product segment cannot cite`
      );
    }
    if (!SKU_PATTERN.test(product.sku)) {
      add('unsafe_display_text', 'warning', String(product.id), 'sku is not identifier-shaped');
    }
    if (product.title.length > MAX_RENDERABLE_TEXT_LENGTH) {
      add('unsafe_display_text', 'warning', String(product.id), 'title exceeds the renderable length bound');
    }
  }

  // ── playbooks ──
  for (const playbook of manifest.playbooks) {
    const slotNames = new Set(playbook.requiredSlots.map((s) => String(s.name)));
    for (const slot of playbook.requireSlotsBeforeRecommend) {
      if (!slotNames.has(String(slot))) {
        add(
          'unknown_reference',
          'warning',
          String(playbook.id),
          `requireSlotsBeforeRecommend names '${slot}', which has no SlotSpec`
        );
      }
    }
    for (const spec of playbook.requiredSlots) {
      if (!copyIds.has(String(spec.questionCopyId))) {
        add(
          'unknown_reference',
          'warning',
          String(playbook.id),
          `slot '${spec.name}' asks with CopyId '${spec.questionCopyId}', which is not in the registry`
        );
      }
      if (spec.values.length === 0) {
        add(
          'invalid_config',
          'warning',
          String(playbook.id),
          `slot '${spec.name}' has an empty vocabulary, so it can never be filled deterministically`
        );
      }
    }
  }

  // ── guardrails ──
  const triggerIds = new Set(
    manifest.playbooks.flatMap((p) => p.escalationTriggers.map((t) => t.id))
  );
  for (const rail of manifest.guardrails) {
    if (rail.kind === 'escalate_on_trigger' && !triggerIds.has(rail.triggerId)) {
      add(
        'unknown_reference',
        'warning',
        rail.triggerId,
        'escalate_on_trigger names a trigger no playbook declares'
      );
    }
  }

  // ── retrieval config ──
  const { answerThreshold, ambiguityMargin, k1, b } = manifest.retrieval;
  if (!Number.isFinite(answerThreshold) || answerThreshold < 0) {
    add('invalid_config', 'error', 'retrieval', 'answerThreshold must be a finite, non-negative number');
  }
  if (!Number.isFinite(ambiguityMargin) || ambiguityMargin < 0) {
    add('invalid_config', 'error', 'retrieval', 'ambiguityMargin must be a finite, non-negative number');
  }
  if (!Number.isFinite(k1) || k1 < 0) {
    add('invalid_config', 'error', 'retrieval', 'k1 must be a finite, non-negative number');
  }
  if (!Number.isFinite(b) || b < 0 || b > 1) {
    add('invalid_config', 'error', 'retrieval', 'b must be a number in [0, 1]');
  }

  // Stable order so the report is diffable between compiles.
  issues.sort(
    (x, y) =>
      compareIds(x.severity, y.severity) ||
      compareIds(x.code, y.code) ||
      compareIds(x.where, y.where) ||
      compareIds(x.detail, y.detail)
  );
  return issues;
}

/** Issues that disqualify the manifest as a whole. */
export function manifestErrors(issues: readonly ManifestIssue[]): ManifestIssue[] {
  return issues.filter((i) => i.severity === 'error');
}

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) dupes.add(value);
    seen.add(value);
  }
  return [...dupes].sort(compareIds);
}

function formatTypes(types: readonly FactValue['type'][]): string {
  return types.length === 0 ? '(nothing)' : types.join(' | ');
}
