"""Offline anomaly detection used to tune the real-time fraud rules.

Online scoring (``packages/core/src/fraud.ts``) is a transparent, weighted logistic
score so every flag can be explained to the customer. Offline, an Isolation Forest
over the same features finds unusual payments without labels; we compare the two
to pick weights and thresholds and to monitor drift.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

FEATURES = ["amount_z", "is_new_merchant", "hour", "velocity_10m", "balance_share"]


def robust_z(amounts: pd.Series) -> pd.Series:
    """Per-series robust z-score using median and MAD (matches fraud.ts)."""
    med = amounts.median()
    mad = 1.4826 * (amounts - med).abs().median()
    return (amounts - med) / max(mad, 500)


def synthetic_features(n: int = 5000, fraud_rate: float = 0.02, seed: int = 3) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n_fraud = int(n * fraud_rate)
    normal = pd.DataFrame(
        {
            "amount_z": rng.normal(0, 1, n - n_fraud),
            "is_new_merchant": rng.random(n - n_fraud) < 0.12,
            "hour": rng.choice(np.arange(7, 23), n - n_fraud),
            "velocity_10m": rng.choice([1, 1, 1, 2, 2, 3], n - n_fraud),
            "balance_share": rng.beta(1.2, 12, n - n_fraud),
            "is_fraud": False,
        }
    )
    fraud = pd.DataFrame(
        {
            # Fraud overlaps with normal behaviour: many scams are daytime, modest payments.
            "amount_z": rng.normal(3.5, 3, n_fraud),
            "is_new_merchant": rng.random(n_fraud) < 0.7,
            "hour": rng.choice(np.arange(0, 24), n_fraud),
            "velocity_10m": rng.choice([1, 2, 3, 4, 5], n_fraud),
            "balance_share": rng.beta(3, 3, n_fraud),
            "is_fraud": True,
        }
    )
    return pd.concat([normal, fraud], ignore_index=True).sample(frac=1, random_state=seed)


def night(hour: pd.Series) -> pd.Series:
    return hour.between(1, 5).astype(float)


def matrix(df: pd.DataFrame) -> np.ndarray:
    return np.column_stack(
        [
            df["amount_z"].clip(-5, 15),
            df["is_new_merchant"].astype(float),
            night(df["hour"]),
            df["velocity_10m"],
            df["balance_share"],
        ]
    )


@dataclass
class AnomalyReport:
    precision_at_k: float
    recall_at_k: float
    k: int


def evaluate(df: pd.DataFrame, contamination: float = 0.02, seed: int = 0) -> AnomalyReport:
    forest = IsolationForest(n_estimators=200, contamination=contamination, random_state=seed)
    forest.fit(matrix(df))
    scores = -forest.score_samples(matrix(df))
    k = max(1, int(len(df) * contamination))
    top = np.argsort(scores)[-k:]
    flagged = df.iloc[top]["is_fraud"]
    total_fraud = int(df["is_fraud"].sum())
    return AnomalyReport(
        precision_at_k=float(flagged.mean()),
        recall_at_k=float(flagged.sum() / max(1, total_fraud)),
        k=k,
    )
