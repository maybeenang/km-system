CREATE TABLE `allocation_configs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`branch_id` integer NOT NULL,
	`period` text NOT NULL,
	`definition` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_by` integer NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `allocation_configs_branch_period_idx` ON `allocation_configs` (`branch_id`,`period`);--> statement-breakpoint
CREATE TABLE `allocation_snapshots` (
	`closing_id` integer PRIMARY KEY NOT NULL,
	`definition` text NOT NULL,
	`result` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`closing_id`) REFERENCES `monthly_closings`(`id`) ON UPDATE no action ON DELETE no action
);
