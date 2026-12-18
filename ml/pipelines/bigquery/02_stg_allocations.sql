-- Latest valid allocation per transaction, one row per split line.
CREATE OR REPLACE TABLE `staging.stg_allocations` AS
WITH latest AS (
  SELECT
    document_id AS transaction_id,
    operation,
    data,
    ROW_NUMBER() OVER (PARTITION BY document_name ORDER BY timestamp DESC) AS rn
  FROM `raw.allocations_raw_changelog`
)
SELECT
  l.transaction_id,
  CAST(JSON_VALUE(l.data, '$.version') AS INT64) AS version,
  JSON_VALUE(item, '$.id') AS line_id,
  JSON_VALUE(item, '$.label') AS line_label,
  JSON_VALUE(item, '$.category') AS category,
  CAST(JSON_VALUE(item, '$.amountPence') AS INT64) AS amount_pence
FROM latest AS l,
  UNNEST(JSON_QUERY_ARRAY(l.data, '$.items')) AS item
WHERE l.rn = 1
  AND l.operation != 'DELETE'; -- a delete means "reset to original category"
