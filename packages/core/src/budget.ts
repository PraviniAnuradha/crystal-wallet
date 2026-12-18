import { SPENDING_CATEGORIES, type Category } from './categories';
import type { Pence } from './money';
import type { SpendLine } from './allocations';

export type MonthKey = `${number}-${string}`; // e.g. "2026-12"

export function monthKey(iso: string): MonthKey {
  return iso.slice(0, 7) as MonthKey;
}

export interface MonthlySpend {
  month: MonthKey;
  totalPence: Pence;
  byCategory: Partial<Record<Category, Pence>>;
}

/** Groups spend lines by calendar month (UTC) and category, oldest month first. */
export function monthlySpend(lines: readonly SpendLine[]): MonthlySpend[] {
  const months = new Map<MonthKey, MonthlySpend>();
  for (const line of lines) {
    const key = monthKey(line.createdAt);
    const entry = months.get(key) ?? { month: key, totalPence: 0, byCategory: {} };
    entry.totalPence += line.amountPence;
    entry.byCategory[line.category] = (entry.byCategory[line.category] ?? 0) + line.amountPence;
    months.set(key, entry);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export interface Budget {
  category: Category;
  limitPence: Pence;
}

export interface BudgetStatus {
  category: Category;
  spentPence: Pence;
  limitPence: Pence;
  remainingPence: Pence;
  /** 0..∞; 1 means exactly at the limit. */
  usage: number;
  state: 'on_track' | 'close' | 'over';
}

export function budgetStatus(
  month: MonthlySpend | undefined,
  budgets: readonly Budget[],
): BudgetStatus[] {
  return budgets.map(({ category, limitPence }) => {
    const spentPence = month?.byCategory[category] ?? 0;
    const usage = limitPence > 0 ? spentPence / limitPence : 0;
    return {
      category,
      spentPence,
      limitPence,
      remainingPence: limitPence - spentPence,
      usage,
      state: usage > 1 ? 'over' : usage >= 0.8 ? 'close' : 'on_track',
    };
  });
}

/** Ordered category breakdown for a month, largest first, zero categories dropped. */
export function categoryBreakdown(
  month: MonthlySpend | undefined,
): { category: Category; amountPence: Pence }[] {
  if (!month) return [];
  return SPENDING_CATEGORIES.map((category) => ({
    category,
    amountPence: month.byCategory[category] ?? 0,
  }))
    .filter((c) => c.amountPence > 0)
    .sort((a, b) => b.amountPence - a.amountPence);
}
