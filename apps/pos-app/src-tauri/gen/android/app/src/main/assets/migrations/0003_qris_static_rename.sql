-- QRIS mode consolidation: the "dynamic" mode was always built from the
-- static payload (client-side EMV conversion), so it becomes the single
-- qris_static method. qris_dynamic stays reserved in the contract enum
-- for a future real QRIS API. Legacy bare "qris" rows fold in too.
UPDATE `orders` SET `payment_method` = 'qris_static' WHERE `payment_method` IN ('qris_dynamic', 'qris');
--> statement-breakpoint
