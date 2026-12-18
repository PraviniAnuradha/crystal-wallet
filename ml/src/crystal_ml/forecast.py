"""Back-test the month-end spend forecast.

Compares the explainable baseline used in the apps (``forecastMonth`` in
``@crystal/core``) with a gradient-boosted regressor. The baseline ships unless the
GBR beats it on MAPE by a clear margin, because explainability matters for
customer-facing money guidance (FCA Consumer Duty).
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_percentage_error


def synthetic_months(n_users: int = 300, months: int = 12, seed: int = 11) -> pd.DataFrame:
    """One row per user-month-day-cutoff with features known on that day and the true total."""
    rng = np.random.default_rng(seed)
    rows = []
    for user in range(n_users):
        daily_mean = rng.uniform(1500, 6000)
        recurring = rng.uniform(5000, 30000)
        for month in range(months):
            seasonal = 1.25 if month in (11,) else 1.0
            daily = rng.gamma(4, daily_mean * seasonal / 4, 30)
            total = daily.sum() + recurring
            for cutoff in (5, 10, 15, 20, 25):
                so_far = daily[:cutoff].sum()
                rows.append(
                    {
                        "user": user,
                        "month": month,
                        "cutoff": cutoff,
                        "discretionary_so_far": so_far,
                        "recurring_paid": recurring * (cutoff / 30 > 0.1),
                        "historical_daily": daily_mean,
                        "upcoming_recurring": recurring * (cutoff / 30 <= 0.1),
                        "true_total": total,
                    }
                )
    return pd.DataFrame(rows)


def baseline(df: pd.DataFrame, days: int = 30) -> np.ndarray:
    """Vectorised version of forecastMonth()."""
    weight = df["cutoff"] / days
    pace = df["discretionary_so_far"] / df["cutoff"]
    rate = weight * pace + (1 - weight) * df["historical_daily"]
    spent = df["discretionary_so_far"] + df["recurring_paid"]
    return (spent + df["upcoming_recurring"] + rate * (days - df["cutoff"])).to_numpy()


def backtest(df: pd.DataFrame) -> dict[str, float]:
    train = df[df["month"] < 9]
    test = df[df["month"] >= 9]
    feats = ["cutoff", "discretionary_so_far", "recurring_paid", "historical_daily", "upcoming_recurring"]
    gbr = GradientBoostingRegressor(random_state=0, n_estimators=200, max_depth=3)
    gbr.fit(train[feats], train["true_total"])
    return {
        "baseline_mape": float(mean_absolute_percentage_error(test["true_total"], baseline(test))),
        "gbr_mape": float(mean_absolute_percentage_error(test["true_total"], gbr.predict(test[feats]))),
    }
