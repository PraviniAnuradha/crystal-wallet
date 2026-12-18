import { describe, expect, it } from 'vitest';
import {
  autoBalance,
  balancedItems,
  defaultSplit,
  remainingToAllocate,
  splitEvenly,
  toSpendLines,
  validateAllocation,
  type Transaction,
} from '../src';

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: 't1',
  uid: 'u1',
  amountPence: -8430,
  merchantName: 'Meadow Superstore',
  description: 'CARD PAYMENT',
  method: 'contactless',
  category: 'groceries',
  categorySource: 'model',
  cashbackPence: 0,
  reference: 'CW-1',
  createdAt: '2026-12-17T17:42:00.000Z',
  ...over,
});

describe('validateAllocation', () => {
  it('accepts a split that adds up exactly', () => {
    const result = validateAllocation(tx(), [
      { id: 'a', label: 'Food', category: 'groceries', amountPence: 5130 },
      { id: 'b', label: 'Jumper', category: 'clothing', amountPence: 2500 },
      { id: 'c', label: 'Medicine', category: 'health', amountPence: 800 },
    ]);
    expect(result.ok).toBe(true);
  });

  it('rejects a split that does not add up and reports the difference', () => {
    const result = validateAllocation(tx(), [
      { id: 'a', label: '', category: 'groceries', amountPence: 8000 },
    ]);
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'total_mismatch', differencePence: 430 }),
    });
  });

  it('rejects splitting incoming money', () => {
    const result = validateAllocation(tx({ amountPence: 5000 }), [
      { id: 'a', label: '', category: 'groceries', amountPence: 5000 },
    ]);
    expect(result.ok).toBe(false);
  });

  it('rejects moving spend into income', () => {
    const result = validateAllocation(tx(), [
      { id: 'a', label: '', category: 'income', amountPence: 8430 },
    ]);
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_category' } });
  });

  it('rejects zero, negative and fractional pence', () => {
    for (const amountPence of [0, -100, 10.5]) {
      const result = validateAllocation(tx(), [
        { id: 'a', label: '', category: 'groceries', amountPence },
      ]);
      expect(result.ok).toBe(false);
    }
  });

  it('rejects duplicate line ids and too many lines', () => {
    expect(
      validateAllocation(tx({ amountPence: -200 }), [
        { id: 'a', label: '', category: 'groceries', amountPence: 100 },
        { id: 'a', label: '', category: 'health', amountPence: 100 },
      ]).ok,
    ).toBe(false);
    const many = Array.from({ length: 21 }, (_, i) => ({
      id: `l${i}`,
      label: '',
      category: 'groceries' as const,
      amountPence: 1,
    }));
    expect(validateAllocation(tx({ amountPence: -21 }), many).ok).toBe(false);
  });
});

describe('toSpendLines', () => {
  it('uses the allocation instead of the original category, without changing the transaction', () => {
    const original = tx();
    const frozen = structuredClone(original);
    const lines = toSpendLines(
      [original],
      new Map([
        [
          't1',
          {
            items: [
              { id: 'a', label: 'Food', category: 'groceries' as const, amountPence: 6430 },
              { id: 'b', label: 'Jumper', category: 'clothing' as const, amountPence: 2000 },
            ],
          },
        ],
      ]),
    );
    expect(lines.map((l) => [l.category, l.amountPence])).toEqual([
      ['groceries', 6430],
      ['clothing', 2000],
    ]);
    expect(original).toEqual(frozen);
  });

  it('falls back to the original category if an allocation is corrupt', () => {
    const lines = toSpendLines(
      [tx()],
      new Map([
        ['t1', { items: [{ id: 'a', label: '', category: 'clothing' as const, amountPence: 1 }] }],
      ]),
    );
    expect(lines).toEqual([
      expect.objectContaining({ category: 'groceries', amountPence: 8430, isSplit: false }),
    ]);
  });

  it('ignores income and transfers', () => {
    expect(
      toSpendLines([tx({ amountPence: 1000 }), tx({ id: 't2', category: 'transfers' })], new Map()),
    ).toEqual([]);
  });
});

describe('helpers', () => {
  it('tracks the remaining amount while editing', () => {
    expect(remainingToAllocate(tx(), [{ amountPence: 3000 }, { amountPence: 1000 }])).toBe(4430);
  });

  it('starts with one line for the whole payment', () => {
    expect(defaultSplit(tx())).toEqual([
      { id: 'line-1', label: 'Meadow Superstore', category: 'groceries', amountPence: 8430 },
    ]);
  });

  it('splits evenly without losing pennies', () => {
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEvenly(8430, 4).reduce((a, b) => a + b)).toBe(8430);
  });
});

describe('auto-balancing split', () => {
  it('works out the rest of the payment from the item prices', () => {
    expect(autoBalance(tx(), [2000, 1000])).toEqual({
      restPence: 5430,
      over: false,
      itemsValid: true,
    });
  });

  it('flags items that add up to more than the payment', () => {
    expect(autoBalance(tx(), [8000, 1000])).toMatchObject({ restPence: -570, over: true });
  });

  it('treats blank or invalid item prices as not yet valid, without breaking the total', () => {
    expect(autoBalance(tx(), [2000, null])).toEqual({
      restPence: 6430,
      over: false,
      itemsValid: false,
    });
  });

  it('always produces a split the server accepts', () => {
    const rest = { id: 'rest', label: 'Food', category: 'groceries' as const };
    const items = [
      { id: 'a', label: 'Jumper', category: 'clothing' as const, amountPence: 2000 },
      { id: 'b', label: 'Speaker', category: 'entertainment' as const, amountPence: 1000 },
    ];
    const { restPence } = autoBalance(
      tx(),
      items.map((i) => i.amountPence),
    );
    expect(validateAllocation(tx(), balancedItems(rest, items, restPence)).ok).toBe(true);
  });

  it('leaves out the rest line when the items use the whole payment', () => {
    const items = [{ id: 'a', label: '', category: 'clothing' as const, amountPence: 8430 }];
    const out = balancedItems({ id: 'rest', label: '', category: 'groceries' }, items, 0);
    expect(out).toEqual(items);
  });
});
