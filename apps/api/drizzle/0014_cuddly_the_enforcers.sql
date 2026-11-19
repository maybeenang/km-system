CREATE TABLE `automatic_closing_config` (
	`id` integer PRIMARY KEY NOT NULL,
	`start_period` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `automatic_closing_jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`branch_id` integer NOT NULL,
	`period` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`last_error` text,
	`last_attempt_at` text,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `automatic_closing_jobs_branch_period_idx` ON `automatic_closing_jobs` (`branch_id`,`period`);--> statement-breakpoint
CREATE UNIQUE INDEX `monthly_closings_branch_period_idx` ON `monthly_closings` (`branch_id`,`period`);
--> statement-breakpoint
INSERT INTO automatic_closing_config (id, start_period) VALUES (1, strftime('%Y-%m', 'now', '+7 hours'));
--> statement-breakpoint
INSERT INTO roles (name, description) VALUES ('system-automatic-closing', 'Identitas internal tutup buku otomatis');
--> statement-breakpoint
INSERT INTO users (name, username, password_hash, role_id, is_active)
SELECT 'Sistem tutup buku', '__system_automatic_closing__', '!disabled', id, 0 FROM roles WHERE name = 'system-automatic-closing';
