CREATE TABLE `setting_keys` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`type` text DEFAULT 'string' NOT NULL,
	`group` text DEFAULT 'general' NOT NULL,
	`default_value` text,
	`description` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `setting_keys_key_unique` ON `setting_keys` (`key`);--> statement-breakpoint
CREATE TABLE `setting_values` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`setting_key_id` integer NOT NULL,
	`branch_id` integer,
	`value` text NOT NULL,
	`updated_by` integer,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`setting_key_id`) REFERENCES `setting_keys`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `setting_values_key_branch_idx` ON `setting_values` (`setting_key_id`,`branch_id`);--> statement-breakpoint
CREATE TABLE `user_permissions` (
	`user_id` integer NOT NULL,
	`permission_id` integer NOT NULL,
	PRIMARY KEY(`user_id`, `permission_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `clients` ADD `showroom_name` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `work_order_id` integer REFERENCES work_orders(id);--> statement-breakpoint
ALTER TABLE `expenses` ADD `type` text DEFAULT 'EXPENSE' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `phone` text;--> statement-breakpoint
ALTER TABLE `work_orders` ADD `payment_status` text DEFAULT 'NA' NOT NULL;--> statement-breakpoint
ALTER TABLE `work_orders` ADD `work_status` text DEFAULT 'ASSIGNED' NOT NULL;--> statement-breakpoint
ALTER TABLE `work_orders` DROP COLUMN `status`;--> statement-breakpoint
ALTER TABLE `branches` DROP COLUMN `address`;--> statement-breakpoint
ALTER TABLE `branches` DROP COLUMN `phone`;