import { z } from 'zod';
import { CATEGORIES, type Category } from './categories';
import { sumPence, type Pence } from './money';
import type { Allocation, AllocationItem, Transaction } from './types';

/**
 * Bill splitting
 * --------------
 * A customer buys clothes, medicine and groceries in one shop at a supermarket.
 * The bank sees ONE transaction ("SUPERSTORE −£84.30, groceries"). The customer can
 * split it into lines and move each line to the right budget category.
 *
 * Rules (enforced here, and again server-side in Cloud Functions):
 *  1. The original transaction is never modified. Splits live in `allocations/{txId}`.
 *  2. Lines must add up EXACTLY to the transaction amount (no inventing spend).
 *  3. Each line is a positive whole number of pence, 1–20 lines, valid category.
 *  4. Incoming money (refunds, salary) cannot be split into spending categories.
 *  5. Every save increments `version` so the change history is auditable.
 *  6. Resetting deletes the allocation; budgets fall back to the original category.
 */

export const MAX_ALLOCATION_ITEMS = 20;

export const allocationItemSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().max(60).default(''),
  category: z.enum(CATEGORIES),
  amountPence: z.number().int().positive(),
});

export const saveAllocationRequestSchema = z.object({
  transactionId: z.string().min(1).max(128),
  items: z.array(allocationItemSchema).min(1).max(MAX_ALLOCATION_ITEMS),
  /** Optimistic concurrency: the version the client last saw (0 if none). */
  expectedVersion: z.number().int().min(0),
});

export type SaveAllocationRequest = z.infer<typeof saveAllocationRequestSchema>;

export type AllocationError =
  | { code: 'not_spending'; message: string }
  | { code: 'total_mismatch'; message: string; differencePence: Pence }
  | { code: 'invalid_category'; message: string }
  | { code: 'invalid_items'; message: string };

export type ValidationResult =
  { ok: true; items: AllocationItem[] } | { ok: false; error: AllocationError };

export function validateAllocation(
  transaction: Pick<Transaction, 'amountPence'>,
  rawItems: unknown,
): ValidationResult {
  if (transaction.amountPence >= 0) {
    return {
      ok: false,
      error: { code: 'not_spending', message: 'Only payments out can be split into categories.' },
    };
  }

  const parsed = z.array(allocationItemSchema).min(1).max(MAX_ALLOCATION_ITEMS).safeParse(rawItems);
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: 'invalid_items', message: parsed.error.issues[0]?.message ?? 'Invalid items' },
    };
  }

  const items = parsed.data;
  if (items.some((i) => i.category === 'income' || i.category === 'transfers')) {
    return {
      ok: false,
      error: {
        code: 'invalid_category',
        message: 'Spending cannot be moved to Income or Transfers.',
      },
    };
  }

  const ids = new Set(items.map((i) => i.id));
  if (ids.size !== items.length) {
    return { ok: false, error: { code: 'invalid_items', message: 'Each line needs a unique id.' } };
  }

  const target = Math.abs(transaction.amountPence);
  const total = sumPence(items.map((i) => i.amountPence));
  if (total !== target) {
    return {
      ok: false,
      error: {
        code: 'total_mismatch',
        message: 'The split must add up to the full payment.',
        differencePence: target - total,
      },
    };
  }

  return { ok: true, items };
}

/** How much of the payment is still unassigned while the customer is editing. */
export function remainingToAllocate(
  transaction: Pick<Transaction, 'amountPence'>,
  items: readonly Pick<AllocationItem, 'amountPence'>[],
): Pence {
  return Math.abs(transaction.amountPence) - sumPence(items.map((i) => i.amountPence || 0));
}

/** Starting point for the split editor: a single line for the whole amount. */
export function defaultSplit(
  transaction: Pick<Transaction, 'amountPence' | 'category' | 'merchantName'>,
): AllocationItem[] {
  return [
    {
      id: 'line-1',
      label: transaction.merchantName,
      category: transaction.category,
      amountPence: Math.abs(transaction.amountPence),
    },
  ];
}

export interface SpendLine {
  transactionId: string;
  category: Category;
  /** Positive spend in pence. */
  amountPence: Pence;
  createdAt: string;
  isSplit: boolean;
}

/**
 * Turns transactions (+ optional customer allocations) into the spend lines used by
 * every budget and chart. This is the ONLY place allocations override categories,
 * so the ledger and the analysis can never drift apart.
 */
export function toSpendLines(
  transactions: readonly Transaction[],
  allocations: ReadonlyMap<string, Pick<Allocation, 'items'>>,
): SpendLine[] {
  const lines: SpendLine[] = [];
  for (const tx of transactions) {
    if (tx.amountPence >= 0 || tx.category === 'transfers') continue;
    const allocation = allocations.get(tx.id);
    const valid = allocation ? validateAllocation(tx, allocation.items) : null;
    if (valid?.ok) {
      for (const item of valid.items) {
        lines.push({
          transactionId: tx.id,
          category: item.category,
          amountPence: item.amountPence,
          createdAt: tx.createdAt,
          isSplit: true,
        });
      }
    } else {
      // Missing or corrupt allocation: safely fall back to the original category.
      lines.push({
        transactionId: tx.id,
        category: tx.category,
        amountPence: -tx.amountPence,
        createdAt: tx.createdAt,
        isSplit: false,
      });
    }
  }
  return lines;
}

/** Splits an amount evenly across n lines, giving leftover pennies to the first lines. */
export function splitEvenly(totalPence: Pence, n: number): Pence[] {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
  const base = Math.floor(totalPence / n);
  const remainder = totalPence - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0));
}

export interface AutoBalance {
  /** What is left for the "rest of the payment" line, in pence. */
  restPence: Pence;
  /** Item prices add up to more than the payment. */
  over: boolean;
  /** Every typed item price is a valid amount above £0. */
  itemsValid: boolean;
}

/**
 * Auto-balancing split: the customer types only the prices of the items they want
 * to move. The first ("rest of the payment") line is always total − items, so the
 * split adds up by construction and no calculator is needed.
 *
 * `itemAmounts` are the parsed item prices; null means "not a valid amount yet".
 */
export function autoBalance(
  transaction: Pick<Transaction, 'amountPence'>,
  itemAmounts: readonly (Pence | null)[],
): AutoBalance {
  const total = Math.abs(transaction.amountPence);
  const itemsValid = itemAmounts.every((a) => a !== null && Number.isSafeInteger(a) && a > 0);
  const restPence = total - sumPence(itemAmounts.map((a) => (a !== null && a > 0 ? a : 0)));
  return { restPence, over: restPence < 0, itemsValid };
}

/**
 * Builds the items to save from the rest line plus the customer's items. The rest
 * line is dropped when it is exactly £0 (the items used the whole payment).
 */
export function balancedItems(
  rest: Omit<AllocationItem, 'amountPence'>,
  items: readonly AllocationItem[],
  restPence: Pence,
): AllocationItem[] {
  return restPence > 0 ? [{ ...rest, amountPence: restPence }, ...items] : [...items];
}
