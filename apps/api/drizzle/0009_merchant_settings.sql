-- Merchant-level behavior settings (single row per merchant).
-- allow_sell_when_out_of_stock: checkout may proceed past zero stock.
CREATE TABLE `merchant_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`allow_sell_when_out_of_stock` integer NOT NULL DEFAULT 1,
	`deleted_at` text,
	`sync_updated_at` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `merchant_settings_scope_sync_idx` ON `merchant_settings` (`merchant_id`,`sync_updated_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchant_settings_merchant_idx` ON `merchant_settings` (`merchant_id`);
