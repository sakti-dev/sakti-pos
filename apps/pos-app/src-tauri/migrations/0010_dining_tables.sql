-- Dining tables: zones + tables for the floor plan, plus order seat links.
-- orders.table_id is a soft-ref (no hard FK) so this migration stays plain
-- ALTERs/CREATEs; multiple live drafts may share one table.
CREATE TABLE `dining_zones` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`x` real DEFAULT 0 NOT NULL,
	`y` real DEFAULT 0 NOT NULL,
	`width` real DEFAULT 100 NOT NULL,
	`height` real DEFAULT 30 NOT NULL,
	`deleted_at` text,
	`is_synced` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `dining_zones_is_synced_idx` ON `dining_zones` (`is_synced`);--> statement-breakpoint
CREATE INDEX `dining_zones_scope_sync_idx` ON `dining_zones` (`merchant_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `dining_tables` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`zone_id` text,
	`label` text NOT NULL,
	`shape` text DEFAULT 'rect' NOT NULL,
	`seats` integer DEFAULT 4 NOT NULL,
	`x` real DEFAULT 0 NOT NULL,
	`y` real DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`deleted_at` text,
	`is_synced` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `dining_tables_is_synced_idx` ON `dining_tables` (`is_synced`);--> statement-breakpoint
CREATE INDEX `dining_tables_scope_sync_idx` ON `dining_tables` (`merchant_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `dining_tables_zone_idx` ON `dining_tables` (`zone_id`);--> statement-breakpoint
ALTER TABLE `orders` ADD `table_id` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `bill_requested_at` text;--> statement-breakpoint
CREATE INDEX `orders_table_idx` ON `orders` (`table_id`);
