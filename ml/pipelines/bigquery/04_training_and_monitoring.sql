-- Training labels for the categoriser.
-- A payment the customer did NOT split is weakly labelled by the model's own guess, so we
-- only keep confident, unsplit rows. Split lines whose label clearly names a product
-- type are strong, human-provided labels.
CREATE OR REPLACE TABLE `analytics.fct_categorised_lines` AS
SELECT
  merchant_name,
  method AS description,
  model_category AS category,
  'model_confident' AS label_source
FROM `staging.stg_transactions`
WHERE amount_pence < 0
  AND category_source = 'model'
  AND category_confidence >= 0.9
  AND transaction_id NOT IN (SELECT transaction_id FROM `staging.stg_allocations`)
UNION ALL
SELECT
  CONCAT(t.merchant_name, ' ', a.line_label) AS merchant_name,
  t.method AS description,
  a.category,
  'customer_split' AS label_source
FROM `staging.stg_allocations` AS a
JOIN `staging.stg_transactions` AS t USING (transaction_id)
WHERE LENGTH(TRIM(a.line_label)) >= 3;

-- Model monitoring: how often customers override the categoriser, by week.
-- A rising override rate signals drift and triggers retraining.
CREATE OR REPLACE TABLE `analytics.mon_model_quality` AS
SELECT
  DATE_TRUNC(DATE(t.created_at), WEEK(MONDAY)) AS week,
  t.model_category,
  COUNT(*) AS payments,
  COUNTIF(a.transaction_id IS NOT NULL AND a.category != t.model_category) AS overridden,
  SAFE_DIVIDE(COUNTIF(a.transaction_id IS NOT NULL AND a.category != t.model_category), COUNT(*)) AS override_rate,
  AVG(t.category_confidence) AS mean_confidence,
  COUNTIF(t.risk_level = 'high') AS high_risk_payments
FROM `staging.stg_transactions` AS t
LEFT JOIN `staging.stg_allocations` AS a USING (transaction_id)
WHERE t.amount_pence < 0
GROUP BY week, t.model_category;
