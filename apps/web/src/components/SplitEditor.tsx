import {
  CATEGORY_META,
  defaultSplit,
  formatGBP,
  parseGBP,
  remainingToAllocate,
  SPENDING_CATEGORIES,
  splitEvenly,
  type Allocation,
  type AllocationItem,
  type Category,
  type Transaction,
} from '@crystal/core';
import { WalletError } from '@crystal/client';
import { useId, useState } from 'react';
import { useWallet } from '../state/WalletProvider';
import { Button, ErrorSummary, Icon } from './ui';

interface Line {
  id: string;
  label: string;
  category: Category;
  amount: string; // what the customer typed, e.g. "12.50"
}

const toLines = (items: AllocationItem[]): Line[] =>
  items.map((i) => ({
    id: i.id,
    label: i.label,
    category: i.category,
    amount: (i.amountPence / 100).toFixed(2),
  }));

/**
 * Bill-split editor.
 *
 * Customer-friendly: starts with one line for the whole payment, shows a live
 * "left to assign" amount, has "Add the rest" and "Split evenly" shortcuts, and the
 * Save button explains why it is disabled.
 * Secure: the original payment is shown read-only and never edited; the server
 * re-validates the split and rejects anything that does not add up.
 */
export function SplitEditor({
  tx,
  allocation,
  onDone,
}: {
  tx: Transaction;
  allocation?: Allocation;
  onDone: () => void;
}) {
  const { api, toast } = useWallet();
  const [lines, setLines] = useState<Line[]>(() => toLines(allocation?.items ?? defaultSplit(tx)));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const baseId = useId();
  const nextId = () => `line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const parsed = lines.map((l) => parseGBP(l.amount));
  const remaining = remainingToAllocate(
    tx,
    parsed.map((p) => ({ amountPence: p ?? 0 })),
  );
  const invalid = parsed.some((p) => p === null || p <= 0);
  const canSave = !invalid && remaining === 0 && !busy;

  const update = (id: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const addLine = () =>
    setLines((ls) => [
      ...ls,
      {
        id: nextId(),
        label: '',
        category: 'other',
        amount: remaining > 0 ? (remaining / 100).toFixed(2) : '',
      },
    ]);

  const splitEvenlyAcross = () => {
    const parts = splitEvenly(Math.abs(tx.amountPence), lines.length);
    setLines((ls) => ls.map((l, i) => ({ ...l, amount: ((parts[i] ?? 0) / 100).toFixed(2) })));
  };

  const save = async () => {
    setErrors([]);
    setBusy(true);
    try {
      const items: AllocationItem[] = lines.map((l, i) => ({
        id: l.id,
        label: l.label.trim(),
        category: l.category,
        amountPence: parsed[i]!,
      }));
      await api.saveAllocation(tx.id, items, allocation?.version ?? 0);
      toast('Split saved. Your budgets now use these categories.');
      onDone();
    } catch (e) {
      setErrors([
        e instanceof WalletError ? e.message : 'We could not save your split. Try again.',
      ]);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    try {
      await api.resetAllocation(tx.id);
      toast(`Split removed. This payment counts as ${CATEGORY_META[tx.category].label} again.`);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="split">
      <ErrorSummary errors={errors} />
      <p className="hint">
        Bought different things in one shop? Split this payment so each part counts in the right
        budget. Your bank record stays exactly as it is.
      </p>

      <ol className="split-lines">
        {lines.map((l, i) => (
          <li key={l.id} className="split-line">
            <div className="field">
              <label htmlFor={`${baseId}-${l.id}-label`}>
                What was it? <span className="optional">(optional)</span>
              </label>
              <input
                id={`${baseId}-${l.id}-label`}
                value={l.label}
                maxLength={60}
                placeholder="e.g. School jumper"
                onChange={(e) => update(l.id, { label: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor={`${baseId}-${l.id}-cat`}>Category</label>
              <select
                id={`${baseId}-${l.id}-cat`}
                value={l.category}
                onChange={(e) => update(l.id, { category: e.target.value as Category })}
              >
                {SPENDING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_META[c].label}
                  </option>
                ))}
              </select>
            </div>
            <div
              className={`field field-amount ${parsed[i] === null && l.amount ? 'field-error' : ''}`}
            >
              <label htmlFor={`${baseId}-${l.id}-amt`}>Amount (£)</label>
              <input
                id={`${baseId}-${l.id}-amt`}
                inputMode="decimal"
                value={l.amount}
                onChange={(e) => update(l.id, { amount: e.target.value })}
                aria-invalid={parsed[i] === null && !!l.amount ? true : undefined}
              />
            </div>
            {lines.length > 1 ? (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}
                aria-label={`Remove line ${i + 1}`}
              >
                <Icon name="trash" />
              </button>
            ) : null}
          </li>
        ))}
      </ol>

      <div
        className={`split-remaining ${remaining === 0 ? 'ok' : 'warn'}`}
        role="status"
        aria-live="polite"
      >
        {remaining === 0 ? (
          <>
            <Icon name="check" /> Everything is assigned: {formatGBP(Math.abs(tx.amountPence))}
          </>
        ) : remaining > 0 ? (
          <>{formatGBP(remaining)} left to assign</>
        ) : (
          <>{formatGBP(-remaining)} too much: the lines add up to more than you paid</>
        )}
      </div>

      <div className="button-row">
        <Button type="button" variant="secondary" onClick={addLine} disabled={lines.length >= 20}>
          <Icon name="plus" /> {remaining > 0 ? 'Add the rest as a new line' : 'Add a line'}
        </Button>
        {lines.length > 1 ? (
          <Button type="button" variant="ghost" onClick={splitEvenlyAcross}>
            Split evenly
          </Button>
        ) : null}
      </div>

      <div className="button-row">
        <Button
          type="button"
          onClick={save}
          disabled={!canSave}
          busy={busy}
          aria-describedby={`${baseId}-why`}
        >
          Save split
        </Button>
        {allocation ? (
          <Button type="button" variant="ghost" onClick={reset} disabled={busy}>
            Undo split
          </Button>
        ) : null}
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      {!canSave && !busy ? (
        <p id={`${baseId}-why`} className="hint">
          {invalid
            ? 'Enter an amount above £0 on every line.'
            : 'The lines must add up to the full payment before you can save.'}
        </p>
      ) : null}
    </div>
  );
}
