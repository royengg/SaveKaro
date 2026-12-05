UPDATE "DealMerchantImage"
SET "nextAttemptAt" = CURRENT_TIMESTAMP,
    "attempts" = 0,
    "outcome" = NULL
WHERE "outcome" IN ('merchant-disabled', 'unsupported-store')
  AND "nextAttemptAt" IS NULL;
