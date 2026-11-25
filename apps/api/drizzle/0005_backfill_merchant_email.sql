-- Backfill merchants.email from the first-joined OWNER's account email.
-- Merchants with no owner row keep NULL (owner decision 2026-11-25).
-- phone is deliberately not backfilled (no signup source) — filled manually.
UPDATE `merchants`
SET `email` = (
  SELECT u.`email`
  FROM `user_merchants` um
  JOIN `users` u ON u.`id` = um.`user_id`
  WHERE um.`merchant_id` = `merchants`.`id` AND um.`role` = 'owner'
  ORDER BY um.`joined_at` ASC
  LIMIT 1
)
WHERE `email` IS NULL;
