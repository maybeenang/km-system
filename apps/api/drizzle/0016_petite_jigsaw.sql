ALTER TABLE `work_orders` ADD `request_key` text;--> statement-breakpoint
ALTER TABLE `work_orders` ADD `request_hash` text;--> statement-breakpoint
CREATE UNIQUE INDEX `work_orders_creator_request_key_idx` ON `work_orders` (`created_by`,`request_key`);