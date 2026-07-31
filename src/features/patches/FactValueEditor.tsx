'use client';

import * as React from 'react';
import { Check, Search } from 'lucide-react';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { cn } from '@/lib/cn';
import type { FactValue } from '@/core/types';
import { ALL_DESTINATIONS, CURRENCIES, DESTINATIONS } from './destinations';
import { FACT_TYPE_LABEL, TEXT_VALUE_MAX, type DraftErrors, type FactDraft } from './model';

export interface FactValueEditorProps {
  idPrefix: string;
  draft: FactDraft;
  accepts: readonly FactValue['type'][];
  errors: DraftErrors;
  onChange: (patch: Partial<FactDraft>) => void;
  disabled?: boolean;
}

/**
 * STRUCTURED INPUTS ONLY.
 *
 * Country multi-selects, day counts, currency amounts, booleans. There is deliberately no
 * control here that composes a customer-facing sentence: the sentence comes from the
 * reviewed template's copy blocks, and this form only supplies the values those copy blocks
 * are written around.
 *
 * The one text control is a `text` FactValue, which the frozen contract describes as
 * "controlled short prose … only ever written by a merchant command". It is capped, it is
 * versioned, it is revocable, and it always renders with a citation attached — so it is a
 * VALUE, not the answer. Its label says so.
 */
export function FactValueEditor({
  idPrefix,
  draft,
  accepts,
  errors,
  onChange,
  disabled,
}: FactValueEditorProps) {
  const types = accepts.length > 0 ? accepts : ([draft.type] as FactValue['type'][]);

  return (
    <div className="flex flex-col gap-3">
      {types.length > 1 ? (
        <Select
          id={`${idPrefix}-type`}
          label="What kind of value is this?"
          hint="The reviewed template accepts more than one shape for this slot."
          value={draft.type}
          disabled={disabled}
          selectSize="sm"
          onChange={(e) => onChange({ type: e.target.value as FactValue['type'] })}
          options={types.map((t) => ({ value: t, label: FACT_TYPE_LABEL[t] }))}
        />
      ) : null}

      {draft.type === 'countries' ? (
        <DestinationPicker
          idPrefix={idPrefix}
          included={draft.included}
          excluded={draft.excluded}
          errors={errors}
          disabled={disabled}
          onChange={onChange}
        />
      ) : null}

      {draft.type === 'window' ? (
        <Input
          id={`${idPrefix}-window`}
          label="Number of days"
          type="number"
          inputMode="numeric"
          min={0}
          max={99999}
          inputSize="sm"
          disabled={disabled}
          value={draft.windowDays}
          error={errors.windowDays}
          hint="A whole number. The renderer writes “30 days” from this."
          onChange={(e) => onChange({ windowDays: e.target.value })}
          className="max-w-[10rem]"
        />
      ) : null}

      {draft.type === 'fee' ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <Input
              id={`${idPrefix}-fee`}
              label="Amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              inputSize="sm"
              disabled={disabled}
              value={draft.feeAmount}
              error={errors.feeAmount}
              onChange={(e) => onChange({ feeAmount: e.target.value })}
              containerClassName="w-[9rem]"
            />
            <Select
              id={`${idPrefix}-currency`}
              label="Currency"
              selectSize="sm"
              disabled={disabled}
              value={draft.feeCurrency}
              onChange={(e) => onChange({ feeCurrency: e.target.value })}
              options={CURRENCIES.map((c) => ({ value: c, label: c }))}
              containerClassName="w-[7rem]"
            />
          </div>
          <Checkbox
            id={`${idPrefix}-free-above`}
            label="Free above a threshold"
            description="Adds “(free over …)” to the composed sentence."
            checked={draft.feeFreeAboveEnabled}
            disabled={disabled}
            onChange={(e) => onChange({ feeFreeAboveEnabled: e.target.checked })}
          />
          {draft.feeFreeAboveEnabled ? (
            <Input
              id={`${idPrefix}-free-above-amount`}
              label={`Free above (${draft.feeCurrency})`}
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              inputSize="sm"
              disabled={disabled}
              value={draft.feeFreeAbove}
              error={errors.feeFreeAbove}
              onChange={(e) => onChange({ feeFreeAbove: e.target.value })}
              containerClassName="w-[9rem]"
            />
          ) : null}
        </div>
      ) : null}

      {draft.type === 'duration' ? (
        <div className="flex flex-wrap items-start gap-3">
          <Input
            id={`${idPrefix}-min`}
            label="Fastest (days)"
            type="number"
            inputMode="numeric"
            min={0}
            inputSize="sm"
            disabled={disabled}
            value={draft.durationMin}
            error={errors.durationMin}
            onChange={(e) => onChange({ durationMin: e.target.value })}
            containerClassName="w-[9rem]"
          />
          <Input
            id={`${idPrefix}-max`}
            label="Slowest (days)"
            type="number"
            inputMode="numeric"
            min={0}
            inputSize="sm"
            disabled={disabled}
            value={draft.durationMax}
            error={errors.durationMax}
            onChange={(e) => onChange({ durationMax: e.target.value })}
            containerClassName="w-[9rem]"
          />
        </div>
      ) : null}

      {draft.type === 'boolean' ? (
        <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-1.5">
          <legend className="text-[0.8125rem] font-medium text-ink">Is this true?</legend>
          <div className="flex flex-wrap gap-2">
            {[
              { v: true, label: 'Yes' },
              { v: false, label: 'No' },
            ].map((opt) => (
              <label
                key={opt.label}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-[0.8125rem] font-medium transition-colors',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                  draft.boolean === opt.v
                    ? 'border-accent-line bg-accent-soft text-accent-soft-ink'
                    : 'border-line-strong bg-surface text-ink-muted hover:bg-surface-2'
                )}
              >
                <input
                  type="radio"
                  name={`${idPrefix}-boolean`}
                  className="sr-only"
                  checked={draft.boolean === opt.v}
                  onChange={() => onChange({ boolean: opt.v })}
                />
                {draft.boolean === opt.v ? (
                  <Check aria-hidden="true" className="size-3.5" />
                ) : null}
                {opt.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {draft.type === 'text' ? (
        <div className="flex flex-col gap-1.5">
          <Input
            id={`${idPrefix}-text`}
            label="The value this slot stands for"
            inputSize="sm"
            maxLength={TEXT_VALUE_MAX + 40}
            disabled={disabled}
            value={draft.text}
            error={errors.text}
            onChange={(e) => onChange({ text: e.target.value })}
            hint="A short value, not a sentence. The reviewed copy around it supplies the greeting, the framing and the sign-off — you supply only the commitment."
          />
          <p
            className={cn(
              'text-right text-[0.6875rem] tabular',
              draft.text.trim().length > TEXT_VALUE_MAX ? 'text-danger-ink' : 'text-ink-subtle'
            )}
          >
            {draft.text.trim().length} / {TEXT_VALUE_MAX}
          </p>
        </div>
      ) : null}
    </div>
  );
}

// ═══════════════════════════ destinations ═══════════════════════════

function DestinationPicker({
  idPrefix,
  included,
  excluded,
  errors,
  disabled,
  onChange,
}: {
  idPrefix: string;
  included: string[];
  excluded: string[];
  errors: DraftErrors;
  disabled?: boolean;
  onChange: (patch: Partial<FactDraft>) => void;
}) {
  const [query, setQuery] = React.useState('');
  const [mode, setMode] = React.useState<'included' | 'excluded'>('included');
  const listId = `${idPrefix}-destinations`;

  const needle = query.trim().toLowerCase();
  const groups = React.useMemo(
    () =>
      DESTINATIONS.map((g) => ({
        region: g.region,
        names: needle ? g.names.filter((n) => n.toLowerCase().includes(needle)) : g.names,
      })).filter((g) => g.names.length > 0),
    [needle]
  );

  function toggle(name: string) {
    if (mode === 'included') {
      onChange({
        included: included.includes(name)
          ? included.filter((n) => n !== name)
          : [...included, name],
        excluded: excluded.filter((n) => n !== name),
      });
    } else {
      onChange({
        excluded: excluded.includes(name)
          ? excluded.filter((n) => n !== name)
          : [...excluded, name],
        included: included.filter((n) => n !== name),
      });
    }
  }

  const selected = mode === 'included' ? included : excluded;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[0.8125rem] font-medium text-ink">Destinations</span>
        <span className="text-xs text-ink-subtle">
          — a closed list, so nobody can invent a destination
        </span>
      </div>

      <div role="group" aria-label="Choose which list you are editing" className="flex gap-1.5">
        {(['included', 'excluded'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            disabled={disabled}
            onClick={() => setMode(m)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[0.8125rem] font-medium transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50',
              mode === m
                ? m === 'included'
                  ? 'border-ok-line bg-ok-soft text-ok-ink'
                  : 'border-danger-line bg-danger-soft text-danger-ink'
                : 'border-line bg-surface text-ink-muted hover:border-line-strong'
            )}
          >
            {m === 'included' ? 'We ship to' : 'We exclude'}
            <span className="tabular text-xs">
              {m === 'included' ? included.length : excluded.length}
            </span>
          </button>
        ))}
      </div>

      {included.length > 0 || excluded.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {included.map((n) => (
            <Chip key={`i-${n}`} tone="ok" name={n} disabled={disabled} onRemove={() => onChange({ included: included.filter((x) => x !== n) })} />
          ))}
          {excluded.map((n) => (
            <Chip key={`e-${n}`} tone="danger" name={n} disabled={disabled} onRemove={() => onChange({ excluded: excluded.filter((x) => x !== n) })} />
          ))}
        </div>
      ) : null}

      <Input
        id={`${idPrefix}-dest-search`}
        aria-label="Filter destinations"
        placeholder={`Filter ${ALL_DESTINATIONS.length} destinations`}
        inputSize="sm"
        disabled={disabled}
        leadingIcon={<Search />}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div
        id={listId}
        role="group"
        aria-label={mode === 'included' ? 'Destinations we ship to' : 'Destinations we exclude'}
        className="scrollbar-thin max-h-56 overflow-y-auto rounded-md border border-line bg-surface"
      >
        {groups.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-ink-subtle">
            No destination matches “{query}”. The list is fixed on purpose.
          </p>
        ) : (
          groups.map((g) => (
            <div key={g.region}>
              <p className="sticky top-0 z-10 border-b border-line bg-surface-2 px-3 py-1 text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
                {g.region}
              </p>
              <ul className="flex flex-col">
                {g.names.map((name) => {
                  const on = selected.includes(name);
                  const otherList =
                    mode === 'included' ? excluded.includes(name) : included.includes(name);
                  return (
                    <li key={name}>
                      <label
                        className={cn(
                          'flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[0.8125rem] transition-colors hover:bg-surface-2',
                          'has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-focus',
                          on ? 'text-ink' : 'text-ink-muted'
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={disabled}
                          onChange={() => toggle(name)}
                          className="size-3.5 shrink-0 cursor-pointer accent-[var(--accent)]"
                        />
                        <span className="min-w-0 flex-1 truncate">{name}</span>
                        {otherList ? (
                          <span className="shrink-0 text-[0.625rem] uppercase tracking-wide text-ink-subtle">
                            {mode === 'included' ? 'excluded' : 'included'}
                          </span>
                        ) : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      {errors.included ? (
        <p className="text-xs text-danger-ink">{errors.included}</p>
      ) : null}
      {errors.excluded ? <p className="text-xs text-danger-ink">{errors.excluded}</p> : null}
    </div>
  );
}

function Chip({
  name,
  tone,
  onRemove,
  disabled,
}: {
  name: string;
  tone: 'ok' | 'danger';
  onRemove: () => void;
  disabled?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[0.6875rem]',
        tone === 'ok'
          ? 'border-ok-line bg-ok-soft text-ok-ink'
          : 'border-danger-line bg-danger-soft text-danger-ink'
      )}
    >
      <span className="truncate">{name}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        aria-label={`Remove ${name}`}
        className="rounded-full px-0.5 leading-none hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:opacity-50"
      >
        ×
      </button>
    </span>
  );
}
