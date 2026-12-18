import {
  budgetStatus,
  categoryBreakdown,
  forecastMonth,
  monthKey,
  monthlySpend,
  toSpendLines,
  type BudgetStatus,
  type Category,
  type Forecast,
  type MonthlySpend,
  type Pence,
} from '@crystal/core';
import type { WalletSnapshot } from './api';

export interface Insights {
  months: MonthlySpend[];
  current: MonthlySpend | undefined;
  breakdown: { category: Category; amountPence: Pence }[];
  budgets: BudgetStatus[];
  forecast: Forecast;
  splitCount: number;
}

/** Derives every chart, budget and forecast number from one snapshot, the same way on web and mobile. */
export function deriveInsights(s: WalletSnapshot, today = new Date()): Insights {
  const lines = toSpendLines(s.transactions, s.allocations);
  const months = monthlySpend(lines);
  const key = monthKey(today.toISOString());
  const current = months.find((m) => m.month === key);
  const previous = months.filter((m) => m.month < key);

  const recurring = new Set(
    s.transactions.filter((t) => t.method === 'direct_debit').map((t) => t.id),
  );
  const thisMonth = lines.filter((l) => l.createdAt.startsWith(key));
  const discretionary = thisMonth
    .filter((l) => !recurring.has(l.transactionId))
    .reduce((a, l) => a + l.amountPence, 0);

  // Historical discretionary daily average over previous months.
  const prevDiscretionary = lines
    .filter((l) => l.createdAt.slice(0, 7) < key && !recurring.has(l.transactionId))
    .reduce((a, l) => a + l.amountPence, 0);
  const historicalDaily = previous.length
    ? prevDiscretionary / (previous.length * 30.4)
    : discretionary / Math.max(1, today.getUTCDate());

  // Direct Debits seen last month on a later day than today are still to come.
  const lastKey = previous.at(-1)?.month;
  const upcoming = s.transactions
    .filter(
      (t) =>
        t.method === 'direct_debit' &&
        lastKey &&
        t.createdAt.startsWith(lastKey) &&
        new Date(t.createdAt).getUTCDate() > today.getUTCDate(),
    )
    .reduce((a, t) => a - t.amountPence, 0);

  const totalBudget = s.budgets.reduce((a, b) => a + b.limitPence, 0);

  return {
    months: months.slice(-6),
    current,
    breakdown: categoryBreakdown(current),
    budgets: budgetStatus(current, s.budgets),
    forecast: forecastMonth({
      today: today.toISOString().slice(0, 10),
      spentSoFarPence: current?.totalPence ?? 0,
      discretionarySoFarPence: discretionary,
      historicalDailyPence: Math.round(historicalDaily),
      upcomingRecurringPence: upcoming,
      budgetPence: totalBudget || undefined,
    }),
    splitCount: s.allocations.size,
  };
}
