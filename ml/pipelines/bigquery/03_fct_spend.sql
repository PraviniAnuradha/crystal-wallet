-- Spend lines with customer allocations applied.
-- Mirrors toSpendLines() in packages/core/src/allocations.ts: an allocation is used
-- only if its lines add up exactly to the payment; otherwise fall back to the
-- original category. The ledger table itself is never modified.
CREATE OR REPLACE TABLE `analytics.fct_spend_lines`
PARTITION BY DATE(created_at)
CLUSTER BY user_key, category AS
WITH spend AS (
  SELECT * FROM `staging.stg_transactions`
  WHERE amount_pence < 0 AND model_category != 'transfers'
),
valid_alloc AS (
  SELECT a.transaction_id
  FROM `staging.stg_allocations` AS a
  JOIN spend AS s USING (transaction_id)
  GROUP BY a.transaction_id, s.amount_pence
  HAVING SUM(a.amount_pence) = -s.amount_pence AND MIN(a.amount_pence) > 0
)
SELECT
  s.transaction_id, s.user_key, s.created_at, s.merchant_name,
  a.category, a.amount_pence, TRUE AS is_split
FROM spend AS s
JOIN `staging.stg_allocations` AS a USING (transaction_id)
WHERE s.transaction_id IN (SELECT transaction_id FROM valid_alloc)
UNION ALL
SELECT
  s.transaction_id, s.user_key, s.created_at, s.merchant_name,
  s.model_category AS category, -s.amount_pence AS amount_pence, FALSE AS is_split
FROM spend AS s
WHERE s.transaction_id NOT IN (SELECT transaction_id FROM valid_alloc);

CREATE OR REPLACE TABLE `analytics.fct_monthly_category_spend` AS
SELECT
  user_key,
  DATE_TRUNC(DATE(created_at, 'Europe/London'), MONTH) AS month,
  category,
  SUM(amount_pence) AS spend_pence,
  COUNT(DISTINCT transaction_id) AS payments
FROM `analytics.fct_spend_lines`
GROUP BY user_key, month, category;
