# Analytics pipeline (Firestore → BigQuery)

```
Firestore (operational)                 BigQuery (analytical)
──────────────────────                  ─────────────────────────────────────────────
users/{uid}/transactions  ──┐  stream   raw.transactions_raw_changelog
users/{uid}/allocations   ──┼────────►  raw.allocations_raw_changelog
users/{uid}/riskEvents    ──┘ (extension)  raw.risk_events_raw_changelog
                                             │
                                             ▼  scheduled queries (hourly)
                                        staging.stg_transactions   (latest version, typed, deduped)
                                        staging.stg_allocations
                                             │
                                             ▼
                                        analytics.fct_spend_lines         (allocations applied)
                                        analytics.fct_monthly_category_spend
                                        analytics.fct_categorised_lines   (training labels)
                                        analytics.mon_model_quality       (drift + override rate)
```

## Why this design

- **Operational and analytical stores are separate.** Firestore serves the apps;
  BigQuery serves analysis and model training, so heavy queries never slow the apps.
- **Change logs, not snapshots.** The official *Stream Firestore to BigQuery*
  extension writes every create, update and delete. Staging models select the
  latest version of each document, which gives a full audit trail.
- **Allocations are applied in one place** (`fct_spend_lines`), the same rule as
  `toSpendLines()` in `@crystal/core`. Analytics and the apps cannot disagree.
- **Customer splits become training labels.** When a customer moves a line from
  "groceries" to "health", that is a high-quality human label. `fct_categorised_lines`
  feeds the next categoriser training run, and `mon_model_quality` tracks how often
  customers override the model, an early warning for drift.
- **Pseudonymised.** `uid` is hashed with a secret salt in staging. Names, emails and KYC
  data are **never** exported (UK GDPR data minimisation).

## Set up

1. Install the extension once per collection (`extensions/*.env` in `firebase/`).
2. Create datasets `raw`, `staging` and `analytics` in `europe-west2` (London).
3. Run the SQL files in order, or schedule them with `bq query --use_legacy_sql=false < file.sql`.
