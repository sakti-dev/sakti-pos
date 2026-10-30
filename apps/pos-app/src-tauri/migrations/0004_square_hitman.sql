ALTER TABLE `orders` ADD `cancelled_by_staff_id` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `approved_by_staff_id` text;--> statement-breakpoint
ALTER TABLE `staff` ADD `username` text;--> statement-breakpoint
ALTER TABLE `staff` ADD `must_change_pin` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `staff` ADD `staff_invite_code` text;--> statement-breakpoint
ALTER TABLE `staff` ADD `staff_invite_expires_at` text;--> statement-breakpoint
ALTER TABLE `registers` DROP COLUMN `pairing_code`;--> statement-breakpoint
ALTER TABLE `registers` DROP COLUMN `pairing_expires_at`;--> statement-breakpoint
UPDATE `staff` SET `username` = lower(replace(trim(`name`), ' ', '_')) WHERE `username` IS NULL;--> statement-breakpoint
UPDATE `staff` SET `username` = `username` || '_' || ((
	SELECT COUNT(*) FROM `staff` AS `s2`
	WHERE `s2`.`merchant_id` = `staff`.`merchant_id`
		AND `s2`.`username` = `staff`.`username`
		AND `s2`.`rowid` < `staff`.`rowid`
) + 1)
WHERE EXISTS (
	SELECT 1 FROM `staff` AS `s3`
	WHERE `s3`.`merchant_id` = `staff`.`merchant_id`
		AND `s3`.`username` = `staff`.`username`
		AND `s3`.`rowid` < `staff`.`rowid`
);--> statement-breakpoint
CREATE UNIQUE INDEX `staff_merchant_username_unique` ON `staff` (`merchant_id`,`username`) WHERE "staff"."username" IS NOT NULL;
