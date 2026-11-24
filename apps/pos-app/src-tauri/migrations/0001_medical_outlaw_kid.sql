CREATE TABLE `cook_timer_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`dish_name` text NOT NULL,
	`target_millis` integer NOT NULL,
	`label` text NOT NULL,
	`entered_at` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`lifted_at` integer
);
