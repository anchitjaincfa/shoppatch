'use client';

import * as React from 'react';
import { CircleDot, HelpCircle, Pencil, ShieldCheck, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatFactValue } from '@/core/runtime/render';
import { cn } from '@/lib/cn';
import type {
  AuthoritativeProvenance,
  FactInput,
  FactKey,
  FactValue,
  PolicyTask,
  ProvenanceSource,
  TemplateSlot,
} from '@/core/types';
import { FactValueEditor } from './FactValueEditor';
import { ProvenancePicker } from './ProvenancePicker';
import {
  FACT_TYPE_LABEL,
  buildFactValue,
  buildProvenance,
  describeSource,
  draftFromInput,
  effectiveFromLabel,
  emptyFactDraft,
  type DraftErrors,
  type FactDraft,
} from './model';

export interface FactAuthorizationRowProps {
  input: FactInput;
  slots: TemplateSlot[];
  accepts: FactValue['type'][];
  sources: readonly ProvenanceSource[];
  actorId: string;
  task: PolicyTask | null;
  busy: boolean;
  canAttest: boolean;
  onProvide: (
    key: FactKey,
    value: FactValue,
    provenance: AuthoritativeProvenance
  ) => Promise<boolean>;
  onUnknown: (key: FactKey) => Promise<boolean>;
}

/**
 * One required fact key, one authorization decision.
 *
 * Two outcomes are offered at the same visual weight: authorize a value with a named source,
 * or say you don't know yet and hand it to someone. Neither is styled as the failure case,
 * and nothing here nags.
 */
export function FactAuthorizationRow({
  input,
  slots,
  accepts,
  sources,
  actorId,
  task,
  busy,
  canAttest,
  onProvide,
  onUnknown,
}: FactAuthorizationRowProps) {
  const provided = input.status === 'provided' ? input : null;
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState<FactDraft>(() =>
    provided ? draftFromInput(provided, accepts) : emptyFactDraft(accepts)
  );
  const [errors, setErrors] = React.useState<DraftErrors>({});
  const [saving, setSaving] = React.useState<'value' | 'unknown' | null>(null);
  const idPrefix = `fact-${String(input.key).replace(/[^a-z0-9]+/gi, '-')}`;

  function openEditor(kind?: 'unknown') {
    setErrors({});
    setDraft(
      provided
        ? { ...draftFromInput(provided, accepts), ...(kind ? { provenanceKind: kind } : {}) }
        : { ...emptyFactDraft(accepts), ...(kind ? { provenanceKind: kind } : {}) }
    );
    setEditing(true);
  }

  function patchDraft(p: Partial<FactDraft>) {
    setDraft((d) => ({ ...d, ...p }));
    setErrors({});
  }

  async function saveUnknown() {
    setSaving('unknown');
    const ok = await onUnknown(input.key);
    setSaving(null);
    if (ok) setEditing(false);
  }

  async function saveValue() {
    const built = buildFactValue(draft);
    if ('errors' in built) {
      setErrors(built.errors);
      return;
    }
    const prov = buildProvenance(draft, { actorId, nowIso: new Date().toISOString() });
    if ('errors' in prov) {
      setErrors(prov.errors);
      return;
    }
    setSaving('value');
    const ok = await onProvide(input.key, built.value, prov.provenance);
    setSaving(null);
    if (ok) setEditing(false);
  }

  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-2.5 border-l-2 px-4 py-3.5 sm:px-5',
        provided ? 'border-l-ok' : 'border-l-warn-line'
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-col gap-1">
          <code className="min-w-0 break-all font-mono text-[0.8125rem] font-medium text-ink">
            {String(input.key)}
          </code>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.6875rem] text-ink-subtle">
            <span>
              fills slot{slots.length === 1 ? '' : 's'}{' '}
              {slots.map((s) => (
                <span key={String(s)} className="font-mono text-ink-muted">
                  {String(s)}{' '}
                </span>
              ))}
            </span>
            {accepts.length > 0 ? (
              <span>
                · accepts {accepts.map((t) => FACT_TYPE_LABEL[t].toLowerCase()).join(' or ')}
              </span>
            ) : null}
          </p>
        </div>
        <Badge variant={provided ? 'ok' : 'warn'} icon={provided ? <ShieldCheck /> : <HelpCircle />}>
          {provided ? 'Authorized' : 'Unknown'}
        </Badge>
      </div>

      {provided && !editing ? (
        <div className="flex flex-col gap-1.5 rounded-lg border border-ok-line bg-ok-soft/40 px-3 py-2.5">
          <p className="min-w-0 break-words text-[0.8125rem] font-medium text-ink">
            {formatFactValue(provided.value)}
          </p>
          <p className="min-w-0 break-words text-xs leading-relaxed text-ink-muted">
            {describeSource(provided.provenance, sources)}
          </p>
          <p className="text-[0.6875rem] text-ink-subtle">
            {effectiveFromLabel(provided.provenance)}
          </p>
        </div>
      ) : null}

      {!provided && !editing && task ? (
        <p className="flex items-center gap-1.5 rounded-lg border border-warn-line bg-warn-soft/50 px-3 py-2 text-xs text-ink-muted">
          <Ticket aria-hidden="true" className="size-3.5 shrink-0 text-warn" />
          Policy task <span className="font-mono">{String(task.id)}</span> is {task.status}
          {task.assignedTo ? ` · assigned to ${String(task.assignedTo)}` : ' · unassigned'}.
        </p>
      ) : null}

      {editing ? (
        <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface-2/60 px-3 py-3">
          {draft.provenanceKind !== 'unknown' ? (
            <FactValueEditor
              idPrefix={idPrefix}
              draft={draft}
              accepts={accepts}
              errors={errors}
              onChange={patchDraft}
              disabled={busy || saving !== null}
            />
          ) : null}
          <ProvenancePicker
            idPrefix={idPrefix}
            draft={draft}
            errors={errors}
            sources={sources}
            onChange={patchDraft}
            disabled={busy || saving !== null}
          />
          <div className="flex flex-wrap items-center gap-2">
            {draft.provenanceKind === 'unknown' ? (
              <Button
                size="sm"
                variant="primary"
                leadingIcon={<Ticket />}
                loading={saving === 'unknown'}
                disabled={busy || !canAttest}
                onClick={saveUnknown}
              >
                Open a policy task
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                leadingIcon={<ShieldCheck />}
                loading={saving === 'value'}
                disabled={busy || !canAttest}
                onClick={saveValue}
              >
                Authorize this value
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || saving !== null}
              onClick={() => {
                setEditing(false);
                setErrors({});
              }}
            >
              Cancel
            </Button>
            {errors.provenanceKind ? (
              <span className="text-xs text-danger-ink">{errors.provenanceKind}</span>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={provided ? 'secondary' : 'primary'}
            leadingIcon={provided ? <Pencil /> : <ShieldCheck />}
            disabled={busy || !canAttest}
            onClick={() => openEditor()}
          >
            {provided ? 'Change this value' : 'Authorize this value'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            leadingIcon={<CircleDot />}
            loading={saving === 'unknown'}
            disabled={busy || !canAttest}
            onClick={provided ? () => openEditor('unknown') : saveUnknown}
          >
            {provided ? 'Withdraw — I don’t know yet' : 'I don’t know yet — assign this'}
          </Button>
          {!canAttest ? (
            <span className="text-xs text-ink-subtle">
              Your role cannot attest facts in this workspace.
            </span>
          ) : null}
        </div>
      )}
    </li>
  );
}
