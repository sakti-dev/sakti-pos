-- Merchant-level behavior settings (single row per merchant).
-- allow_sell_when_out_of_stock: checkout may proceed past zero stock.
CREATE TABLE `merchant_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`allow_sell_when_out_of_stock` integer NOT NULL DEFAULT true,
	`deleted_at` text,
	`is_synced` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `merchant_settings_is_synced_idx` ON `merchant_settings` (`is_synced`);--> statement-breakpoint
CREATE UNIQUE INDEX `merchant_settings_merchant_idx` ON `merchant_settings` (`merchant_id`);--> statement-breakpoint
