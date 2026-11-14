CREATE TABLE `claims` (
	`claimed_at` integer NOT NULL,
	`exp` integer NOT NULL,
	`tid` text NOT NULL,
	`tx` text NOT NULL,
	PRIMARY KEY(`tid`, `tx`)
);
--> statement-breakpoint
CREATE TABLE `hotspot_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`voucher_id` text NOT NULL,
	`tenant_id` text NOT NULL,
	`username` text NOT NULL,
	`password` text NOT NULL,
	`device_hint` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`voucher_id`) REFERENCES `hotspot_vouchers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tenant_id`) REFERENCES `hotspot_tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `hotspot_tenants` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`secret` text NOT NULL,
	`router_host` text NOT NULL,
	`router_rest_url` text NOT NULL,
	`api_user` text NOT NULL,
	`api_password` text NOT NULL,
	`template_id` text NOT NULL,
	`branding` text,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hotspot_tenants_slug_unique` ON `hotspot_tenants` (`slug`);--> statement-breakpoint
CREATE TABLE `hotspot_vouchers` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`payload` text NOT NULL,
	`sig` text NOT NULL,
	`tx` text NOT NULL,
	`dur` integer NOT NULL,
	`max_splits` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`nonce` text,
	`status` text NOT NULL,
	`claimed_at` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `hotspot_tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hotspot_vouchers_tx_unique` ON `hotspot_vouchers` (`tx`);