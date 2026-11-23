PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_closing_work_order_snapshots` (
	`work_order_id` integer PRIMARY KEY NOT NULL,
	`closing_id` integer NOT NULL,
	`client_id` integer,
	`client_name` text,
	`showroom_name` text,
	`plate_number` text,
	`vehicle_info` text,
	`description` text,
	`completed_at` text,
	`amount` integer NOT NULL,
	`payment_status` text NOT NULL,
	FOREIGN KEY (`work_order_id`) REFERENCES `work_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`closing_id`) REFERENCES `monthly_closings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_closing_work_order_snapshots`("work_order_id", "closing_id", "client_id", "client_name", "showroom_name", "plate_number", "vehicle_info", "description", "completed_at", "amount", "payment_status") SELECT "work_order_id", "closing_id", "client_id", "client_name", "showroom_name", "plate_number", "vehicle_info", "description", "completed_at", "amount", "payment_status" FROM `closing_work_order_snapshots`;--> statement-breakpoint
DROP TABLE `closing_work_order_snapshots`;--> statement-breakpoint
ALTER TABLE `__new_closing_work_order_snapshots` RENAME TO `closing_work_order_snapshots`;--> statement-breakpoint
CREATE TABLE `__new_work_orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`branch_id` integer NOT NULL,
	`client_id` integer,
	`created_by` integer NOT NULL,
	`request_key` text,
	`request_hash` text,
	`assigned_to` integer,
	`closing_id` integer,
	`plate_number` text,
	`vehicle_info` text,
	`description` text,
	`total_amount` integer DEFAULT 0 NOT NULL,
	`payment_status` text DEFAULT 'NA' NOT NULL,
	`closing_payment_status` text,
	`work_status` text DEFAULT 'PENDING' NOT NULL,
	`reject_reason` text,
	`completed_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`closing_id`) REFERENCES `monthly_closings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_work_orders`("id", "branch_id", "client_id", "created_by", "request_key", "request_hash", "assigned_to", "closing_id", "plate_number", "vehicle_info", "description", "total_amount", "payment_status", "closing_payment_status", "work_status", "reject_reason", "completed_at", "created_at", "updated_at") SELECT "id", "branch_id", "client_id", "created_by", "request_key", "request_hash", "assigned_to", "closing_id", "plate_number", "vehicle_info", "description", "total_amount", "payment_status", "closing_payment_status", "work_status", "reject_reason", "completed_at", "created_at", "updated_at" FROM `work_orders`;--> statement-breakpoint
DROP TABLE `work_orders`;--> statement-breakpoint
ALTER TABLE `__new_work_orders` RENAME TO `work_orders`;--> statement-breakpoint
CREATE UNIQUE INDEX `work_orders_creator_request_key_idx` ON `work_orders` (`created_by`,`request_key`);--> statement-breakpoint
PRAGMA foreign_keys=ON;