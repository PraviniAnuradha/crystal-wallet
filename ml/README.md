# Crystal Wallet — ML and data

| Model | Where it runs | Algorithm | Why |
|---|---|---|---|
| Transaction categoriser | Cloud Function on each new payment (TypeScript) | Multinomial Naive Bayes, word unigrams and bigrams | Strong on short merchant strings; exports to small JSON, so there's no model server |
| Fraud and anomaly | Cloud Function, real time | Explainable weighted logistic score; tuned offline with an Isolation Forest | Every flag can be explained to the customer (FCA Consumer Duty) |
| Month-end forecast | In the apps (`@crystal/core`) | Pace-weighted baseline; back-tested against gradient boosting | The baseline won the back-test, so the simpler, explainable model ships |

## Results (synthetic data, `reports/latest.json`)

- **Categoriser:** 85% accuracy and 0.74 macro F1 on **brands never seen in training**,
  with 4% label noise. A random split scored 1.0, which was brand-name leakage, so the
  evaluation uses `GroupShuffleSplit` by brand.
- **Anomaly:** Isolation Forest precision@k ≈ 0.9, against ≈ 0.02 for random flagging.
- **Forecast:** baseline MAPE 5.4% against gradient boosting 7.3% on held-out months.

## Run

```bash
cd ml
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
python -m crystal_ml.cli all --version nb-1.0.1   # trains and writes packages/core/model/categoriser.json
pytest
```

## Train-serve parity

The tokeniser exists twice: `src/crystal_ml/text.py` for training and
`packages/core/src/categoriser.ts` for serving. Both test suites run the same fixtures
(`packages/core/test/fixtures/tokenize.json`), so a change to one side that the other
lacks fails CI.

## Feedback loop

Customer bill splits are stored as allocations. They become labelled training data in
`analytics.fct_categorised_lines`, and the override rate in `analytics.mon_model_quality`
shows when to retrain. See `pipelines/bigquery/`.
