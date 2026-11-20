CREATE TABLE `closing_work_order_snapshots` (
	`work_order_id` integer PRIMARY KEY NOT NULL,
	`closing_id` integer NOT NULL,
	`client_id` integer NOT NULL,
	`client_name` text NOT NULL,
	`showroom_name` text,
	`plate_number` text NOT NULL,
	`vehicle_info` text,
	`amount` integer NOT NULL,
	`payment_status` text NOT NULL,
	FOREIGN KEY (`work_order_id`) REFERENCES `work_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`closing_id`) REFERENCES `monthly_closings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `expenses` ADD `request_key` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `request_hash` text;--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_creator_request_key_idx` ON `expenses` (`created_by`,`request_key`);