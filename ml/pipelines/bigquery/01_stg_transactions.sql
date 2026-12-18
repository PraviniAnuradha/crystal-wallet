-- Latest version of each transaction, typed and pseudonymised.
-- Source: Stream Firestore to BigQuery changelog for users/{uid}/transactions.
CREATE OR REPLACE TABLE `staging.stg_transactions`
PARTITION BY DATE(created_at)
CLUSTER BY user_key AS
WITH latest AS (
  SELECT
    document_id,
    operation,
    data,
    ROW_NUMBER() OVER (PARTITION BY document_name ORDER BY timestamp DESC) AS rn
  FROM `raw.transactions_raw_changelog`
)
SELECT
  document_id AS transaction_id,
  TO_HEX(SHA256(CONCAT(JSON_VALUE(data, '$.uid'), @uid_salt))) AS user_key,
  CAST(JSON_VALUE(data, '$.amountPence') AS INT64) AS amount_pence,
  JSON_VALUE(data, '$.merchantName') AS merchant_name,
  JSON_VALUE(data, '$.method') AS method,
  JSON_VALUE(data, '$.category') AS model_category,
  JSON_VALUE(data, '$.categorySource') AS category_source,
  SAFE_CAST(JSON_VALUE(data, '$.categoryConfidence') AS FLOAT64) AS category_confidence,
  CAST(JSON_VALUE(data, '$.cashbackPence') AS INT64) AS cashback_pence,
  JSON_VALUE(data, '$.risk.level') AS risk_level,
  SAFE_CAST(JSON_VALUE(data, '$.risk.score') AS FLOAT64) AS risk_score,
  TIMESTAMP(JSON_VALUE(data, '$.createdAt')) AS created_at
FROM latest
WHERE rn = 1
  AND operation != 'DELETE';
