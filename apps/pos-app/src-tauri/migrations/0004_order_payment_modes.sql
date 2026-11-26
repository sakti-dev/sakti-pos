-- Two payment modes: unpaid "draft" (held tab) orders have no payment
-- method yet, so the NOT NULL constraint is dropped via table rebuild
-- (SQLite cannot ALTER a constraint) and customer_name identifies held
-- tabs. Applied on device by the bundled migrator (baresync splits on
-- the singular statement-breakpoint marker).
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `orders_new` (
	`id` text PRIMARY KEY NOT NULL,
	`outlet_id` text NOT NULL,
	`register_id` text,
	`staff_id` text,
	`order_number` text NOT NULL,
	`total_minor_units` integer NOT NULL,
	`payment_method` text,
	`customer_name` text,
	`amount_paid_minor_units` integer,
	`change_amount_minor_units` integer,
	`tax_minor_units` integer DEFAULT 0 NOT NULL,
	`service_charge_minor_units` integer DEFAULT 0 NOT NULL,
	`tax_percentage` integer DEFAULT 0 NOT NULL,
	`service_charge_percentage` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`wallet_id` text,
	`cancelled_by_staff_id` text,
	`approved_by_staff_id` text,
	`deleted_at` text,
	`is_synced` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`outlet_id`) REFERENCES `outlets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`register_id`) REFERENCES `registers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `orders_new` (`id`,`outlet_id`,`register_id`,`staff_id`,`order_number`,`total_minor_units`,`payment_method`,`amount_paid_minor_units`,`change_amount_minor_units`,`tax_minor_units`,`service_charge_minor_units`,`tax_percentage`,`service_charge_percentage`,`status`,`wallet_id`,`cancelled_by_staff_id`,`approved_by_staff_id`,`deleted_at`,`is_synced`,`created_at`,`updated_at`)
SELECT `id`,`outlet_id`,`register_id`,`staff_id`,`order_number`,`total_minor_units`,`payment_method`,`amount_paid_minor_units`,`change_amount_minor_units`,`tax_minor_units`,`service_charge_minor_units`,`tax_percentage`,`service_charge_percentage`,`status`,`wallet_id`,`cancelled_by_staff_id`,`approved_by_staff_id`,`deleted_at`,`is_synced`,`created_at`,`updated_at` FROM `orders`;
--> statement-breakpoint
DROP TABLE `orders`;
--> statement-breakpoint
ALTER TABLE `orders_new` RENAME TO `orders`;
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_outlet_number_unique` ON `orders` (`outlet_id`,`order_number`);
--> statement-breakpoint
CREATE INDEX `orders_is_synced_idx` ON `orders` (`is_synced`);
--> statement-breakpoint
CREATE INDEX `orders_outlet_created_idx` ON `orders` (`outlet_id`,`created_at`);
--> statement-breakpoint
PRAGMA foreign_keys=ON;
