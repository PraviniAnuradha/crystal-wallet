import {
  autoBalance,
  balancedItems,
  CATEGORY_META,
  formatGBP,
  parseGBP,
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

interface RestLine {
  id: string;
  label: string;
  category: Category;
}

interface ItemLine extends RestLine {
  amount: string; // what the customer typed, e.g. "12.50"
}

const newId = () => `line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const pounds = (pence: number) => (pence / 100).toFixed(2);

/**
 * Bill-split editor with automatic balancing.
 *
 * The customer only types the prices of the items they want to move (a jumper, a
 * speaker…). The first line, "Rest of the payment", is worked out for them as
 * total − items, so the split always adds up and no calculator is needed.
 *
 * Secure: the original payment is never edited, and the server re-validates that the
 * saved lines add up exactly.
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
  const saved = allocation?.items ?? [];
  const [rest, setRest] = useState<RestLine>(() => ({
    id: saved[0]?.id ?? 'rest',
    label: saved[0]?.label ?? '',
    category: saved[0]?.category ?? tx.category,
  }));
  const [items, setItems] = useState<ItemLine[]>(() =>
    saved.length > 1
      ? saved.slice(1).map((i) => ({ ...i, amount: pounds(i.amountPence) }))
      : [{ id: newId(), label: '', category: 'other', amount: '' }],
  );
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const baseId = useId();

  const total = Math.abs(tx.amountPence);
  const parsed = items.map((i) => (i.amount.trim() === '' ? null : parseGBP(i.amount)));
  const { restPence, over, itemsValid } = autoBalance(tx, parsed);
  const typedBad = items.some(
    (i, n) => i.amount.trim() !== '' && (parsed[n] === null || parsed[n] === 0),
  );
  const canSave = itemsValid && !over && items.length > 0 && !busy;

  const update = (id: string, patch: Partial<ItemLine>) =>
    setItems((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const splitEvenlyAcross = () => {
    // Share the payment equally between the rest line and every item.
    const parts = splitEvenly(total, items.length + 1);
    setItems((ls) => ls.map((l, i) => ({ ...l, amount: pounds(parts[i + 1] ?? 0) })));
  };

  const save = async () => {
    setErrors([]);
    setBusy(true);
    try {
      const itemList: AllocationItem[] = items.map((l, i) => ({
        id: l.id,
        label: l.label.trim(),
        category: l.category,
        amountPence: parsed[i]!,
      }));
      const lines = balancedItems({ ...rest, label: rest.label.trim() }, itemList, restPence);
      await api.saveAllocation(tx.id, lines, allocation?.version ?? 0);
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

  const why = over
    ? 'Your items cost more than the payment. Lower an item price.'
    : typedBad
      ? 'Enter each item price as an amount above £0, for example 12.50.'
      : !itemsValid
        ? 'Enter a price for every item, or remove the empty item.'
        : null;

  return (
    <div className="split">
      <ErrorSummary errors={errors} />
      <p className="hint">
        Enter the price of each item you want to move to another budget. We work out the rest for
        you. Your bank record stays exactly as it is.
      </p>

      <ol className="split-lines">
        {items.map((l, i) => {
          const bad = l.amount.trim() !== '' && (parsed[i] === null || parsed[i] === 0);
          return (
            <li key={l.id} className="split-line">
              <div className="field">
                <label htmlFor={`${baseId}-${l.id}-label`}>
                  Item {i + 1} <span className="optional">(optional name)</span>
                </label>
                <input
                  id={`${baseId}-${l.id}-label`}
                  value={l.label}
                  maxLength={60}
                  placeholder="e.g. Knitwear"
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
              <div className={`field field-amount ${bad ? 'field-error' : ''}`}>
                <label htmlFor={`${baseId}-${l.id}-amt`}>Price (£)</label>
                <input
                  id={`${baseId}-${l.id}-amt`}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={l.amount}
                  onChange={(e) => update(l.id, { amount: e.target.value })}
                  aria-invalid={bad ? true : undefined}
                />
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setItems((ls) => ls.filter((x) => x.id !== l.id))}
                aria-label={`Remove item ${i + 1}`}
              >
                <Icon name="trash" />
              </button>
            </li>
          );
        })}

        <li className={`split-line split-rest ${over ? 'split-rest-over' : ''}`}>
          <div className="field">
            <label htmlFor={`${baseId}-rest-label`}>
              Rest of the payment <span className="optional">(optional name)</span>
            </label>
            <input
              id={`${baseId}-rest-label`}
              value={rest.label}
              maxLength={60}
              placeholder="e.g. Weekly food shop"
              onChange={(e) => setRest({ ...rest, label: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor={`${baseId}-rest-cat`}>Category</label>
            <select
              id={`${baseId}-rest-cat`}
              value={rest.category}
              onChange={(e) => setRest({ ...rest, category: e.target.value as Category })}
            >
              {SPENDING_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </div>
          <div className="field field-amount">
            <span className="label-text" id={`${baseId}-rest-amt-label`}>
              Amount <span className="optional">(automatic)</span>
            </span>
            <output
              className="auto-amount"
              aria-labelledby={`${baseId}-rest-amt-label`}
              aria-live="polite"
            >
              {over ? formatGBP(0) : formatGBP(restPence)}
            </output>
          </div>
        </li>
      </ol>

      <div className={`split-remaining ${over ? 'warn' : 'ok'}`} role="status" aria-live="polite">
        {over ? (
          <>
            <Icon name="alert" /> Your items cost {formatGBP(-restPence)} more than the{' '}
            {formatGBP(total)} payment
          </>
        ) : (
          <>
            <Icon name="check" /> Adds up to {formatGBP(total)}:{' '}
            {restPence > 0
              ? `${formatGBP(restPence)} stays in ${CATEGORY_META[rest.category].label}`
              : 'your items use the whole payment'}
          </>
        )}
      </div>

      <div className="button-row">
        <Button
          type="button"
          variant="secondary"
          disabled={items.length >= 19}
          onClick={() =>
            setItems((ls) => [...ls, { id: newId(), label: '', category: 'other', amount: '' }])
          }
        >
          <Icon name="plus" /> Add an item
        </Button>
        {items.length > 0 ? (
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
          aria-describedby={why ? `${baseId}-why` : undefined}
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
      {why && !busy ? (
        <p id={`${baseId}-why`} className="hint">
          {why}
        </p>
      ) : items.length === 0 ? (
        <p className="hint">Add an item to split this payment.</p>
      ) : null}
    </div>
  );
}
