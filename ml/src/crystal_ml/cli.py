"""Command line entry point: ``python -m crystal_ml.cli [categoriser|anomaly|forecast|all]``."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import anomaly, categoriser, forecast, synthetic

REPO = Path(__file__).resolve().parents[3]
MODEL_PATH = REPO / "packages" / "core" / "model" / "categoriser.json"
REPORT_PATH = REPO / "ml" / "reports" / "latest.json"


def run_categoriser(version: str | None) -> dict:
    result = categoriser.train(synthetic.generate())
    payload = categoriser.export(result, MODEL_PATH, version)
    print(result.report)
    print(f"Exported {payload['version']} with {len(payload['vocabulary'])} tokens to {MODEL_PATH}")
    return {"categoriser_macro_f1": result.macro_f1}


def run_anomaly() -> dict:
    report = anomaly.evaluate(anomaly.synthetic_features())
    print(f"Isolation Forest precision@{report.k}={report.precision_at_k:.3f} recall={report.recall_at_k:.3f}")
    return {"anomaly_precision_at_k": report.precision_at_k, "anomaly_recall_at_k": report.recall_at_k}


def run_forecast() -> dict:
    metrics = forecast.backtest(forecast.synthetic_months())
    print(f"Forecast MAPE baseline={metrics['baseline_mape']:.3%} gbr={metrics['gbr_mape']:.3%}")
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Train and evaluate Crystal Wallet models")
    parser.add_argument("task", choices=["categoriser", "anomaly", "forecast", "all"], default="all", nargs="?")
    parser.add_argument("--version", help="Model version label, e.g. nb-1.0.0")
    args = parser.parse_args()

    metrics: dict = {}
    if args.task in ("categoriser", "all"):
        metrics |= run_categoriser(args.version)
    if args.task in ("anomaly", "all"):
        metrics |= run_anomaly()
    if args.task in ("forecast", "all"):
        metrics |= run_forecast()

    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps({k: round(v, 4) for k, v in metrics.items()}, indent=2) + "\n")


if __name__ == "__main__":
    main()
