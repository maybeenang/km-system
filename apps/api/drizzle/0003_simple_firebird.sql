CREATE TABLE `work_order_photos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`work_order_id` integer NOT NULL,
	`type` text NOT NULL,
	`storage_key` text NOT NULL,
	`mime_type` text DEFAULT 'image/jpeg' NOT NULL,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`uploaded_by` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`work_order_id`) REFERENCES `work_orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_work_orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`branch_id` integer NOT NULL,
	`client_id` integer NOT NULL,
	`created_by` integer NOT NULL,
	`assigned_to` integer,
	`closing_id` integer,
	`plate_number` text NOT NULL,
	`vehicle_info` text,
	`description` text,
	`total_amount` integer DEFAULT 0 NOT NULL,
	`payment_status` text DEFAULT 'NA' NOT NULL,
	`work_status` text DEFAULT 'PENDING' NOT NULL,
	`reject_reason` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`closing_id`) REFERENCES `monthly_closings`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_work_orders`("id", "branch_id", "client_id", "created_by", "assigned_to", "closing_id", "plate_number", "vehicle_info", "description", "total_amount", "payment_status", "work_status", "reject_reason", "created_at", "updated_at") SELECT "id", "branch_id", "client_id", "created_by", "assigned_to", "closing_id", "plate_number", "vehicle_info", "description", "total_amount", "payment_status", "work_status", "reject_reason", "created_at", "updated_at" FROM `work_orders`;--> statement-breakpoint
DROP TABLE `work_orders`;--> statement-breakpoint
ALTER TABLE `__new_work_orders` RENAME TO `work_orders`;--> statement-breakpoint
PRAGMA foreign_keys=ON;