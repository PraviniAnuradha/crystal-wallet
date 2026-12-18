import json
from pathlib import Path

import pytest

from crystal_ml import anomaly, categoriser, forecast, synthetic
from crystal_ml.text import tokenize

REPO = Path(__file__).resolve().parents[2]
FIXTURES = json.loads((REPO / "packages/core/test/fixtures/tokenize.json").read_text())
MODEL = REPO / "packages/core/model/categoriser.json"


@pytest.mark.parametrize("case", FIXTURES, ids=lambda c: c["input"] or "empty")
def test_tokenizer_matches_typescript_fixtures(case):
    assert tokenize(case["input"]) == case["tokens"]


def test_categoriser_generalises_to_unseen_brands():
    result = categoriser.train(synthetic.generate(n=3000, seed=1))
    # Held-out brands with 4% label noise: anything near 1.0 would mean leakage.
    assert 0.6 < result.macro_f1 < 0.99


def test_exported_model_is_valid_and_predicts(tmp_path):
    result = categoriser.train(synthetic.generate(n=2000, seed=2))
    payload = categoriser.export(result, tmp_path / "m.json", version="test")
    n_classes, n_vocab = len(payload["classes"]), len(payload["vocabulary"])
    assert len(payload["featureLogProb"]) == n_classes
    assert all(len(row) == n_vocab for row in payload["featureLogProb"])
    assert categoriser.predict(payload, "WELLSPRING PHARMACY")[0] == "health"
    assert categoriser.predict(payload, "ZZZZ")[0] == "other"


def test_committed_model_exists_and_is_versioned():
    payload = json.loads(MODEL.read_text())
    assert payload["version"].startswith("nb-")
    assert payload["metrics"]["macroF1"] > 0.6


def test_isolation_forest_beats_random_flagging():
    report = anomaly.evaluate(anomaly.synthetic_features(n=3000))
    assert report.precision_at_k > 0.3  # random flagging would score ~0.02


def test_forecast_baseline_is_accurate_enough_to_ship():
    metrics = forecast.backtest(forecast.synthetic_months(n_users=80, months=12))
    assert metrics["baseline_mape"] < 0.10
