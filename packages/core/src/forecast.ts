import type { Pence } from './money';

/**
 * End-of-month spending forecast.
 *
 * Forecast = spent so far
 *          + known recurring payments still due this month (Direct Debits, subscriptions)
 *          + expected discretionary spend for the remaining days.
 *
 * Expected discretionary daily spend blends this month's pace with the customer's
 * historical average, weighting this month more as the month goes on. This is a
 * simple, explainable baseline; `ml/src/crystal_ml/forecast.py` back-tests it
 * against a gradient-boosted model.
 */
export interface ForecastInput {
  /** ISO date for "today" (Europe/London calendar day). */
  today: string;
  spentSoFarPence: Pence;
  /** Discretionary (non-recurring) part of spentSoFarPence. */
  discretionarySoFarPence: Pence;
  /** Average discretionary spend per day over previous months. */
  historicalDailyPence: Pence;
  /** Recurring payments expected later this month. */
  upcomingRecurringPence: Pence;
  budgetPence?: Pence;
}

export interface Forecast {
  projectedTotalPence: Pence;
  lowPence: Pence;
  highPence: Pence;
  daysRemaining: number;
  /** Safe-to-spend per day for the rest of the month to stay on budget. */
  safeDailyPence: Pence | null;
  overBudget: boolean;
}

export function daysInMonth(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

export function forecastMonth(input: ForecastInput): Forecast {
  const [y, m, d] = input.today.slice(0, 10).split('-').map(Number) as [number, number, number];
  const total = daysInMonth(y, m);
  const elapsed = Math.max(1, d);
  const daysRemaining = total - d;

  const currentPace = input.discretionarySoFarPence / elapsed;
  const weight = elapsed / total; // trust this month more as it goes on
  const dailyRate = weight * currentPace + (1 - weight) * input.historicalDailyPence;

  const expectedRest = dailyRate * daysRemaining;
  const projected = Math.round(input.spentSoFarPence + input.upcomingRecurringPence + expectedRest);
  // Uncertainty narrows as fewer days remain.
  const band = Math.round(expectedRest * 0.25);

  const budget = input.budgetPence;
  const safeDailyPence =
    budget === undefined
      ? null
      : Math.max(
          0,
          Math.floor(
            (budget - input.spentSoFarPence - input.upcomingRecurringPence) /
              Math.max(1, daysRemaining),
          ),
        );

  return {
    projectedTotalPence: projected,
    lowPence: projected - band,
    highPence: projected + band,
    daysRemaining,
    safeDailyPence,
    overBudget: budget !== undefined && projected > budget,
  };
}
