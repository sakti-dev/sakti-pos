-- Two payment modes: unpaid "draft" (held tab) orders have no payment
-- method yet, so the NOT NULL constraint on payment_method must go.
--
-- SQLite cannot ALTER a constraint, and a table rebuild (DROP TABLE of a
-- referenced parent) trips FOREIGN KEY with the migrator's connection —
-- foreign_keys=ON there and PRAGMA inside a transaction is ignored. So:
-- add a nullable copy column, carry the data over, drop the NOT NULL
-- column, rename. Plain ALTERs only — FK untouched. (DROP COLUMN moves
-- the column to the table's tail; order is irrelevant to by-name SQL.)
-- customer_name identifies held tabs.
ALTER TABLE `orders` ADD COLUMN `payment_method_new` text;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `customer_name` text;
--> statement-breakpoint
UPDATE `orders` SET `payment_method_new` = `payment_method`;
--> statement-breakpoint
ALTER TABLE `orders` DROP COLUMN `payment_method`;
--> statement-breakpoint
ALTER TABLE `orders` RENAME COLUMN `payment_method_new` TO `payment_method`;
