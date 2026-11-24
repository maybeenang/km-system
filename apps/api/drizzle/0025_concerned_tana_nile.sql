CREATE INDEX `attendances_user_status_id_idx` ON `attendances` (`user_id`,`status`,`id`);--> statement-breakpoint
CREATE INDEX `attendances_branch_user_id_idx` ON `attendances` (`branch_id`,`user_id`,`id`);--> statement-breakpoint
CREATE INDEX `auth_sessions_expires_at_idx` ON `auth_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `closing_wo_snapshots_closing_payment_idx` ON `closing_work_order_snapshots` (`closing_id`,`payment_status`);--> statement-breakpoint
CREATE INDEX `expenses_branch_date_idx` ON `expenses` (`branch_id`,`transaction_date`,`created_at`);--> statement-breakpoint
CREATE INDEX `expenses_closing_branch_idx` ON `expenses` (`closing_id`,`branch_id`);--> statement-breakpoint
CREATE INDEX `expenses_work_order_id_idx` ON `expenses` (`work_order_id`);--> statement-breakpoint
CREATE INDEX `location_logs_attendance_id_idx` ON `location_logs` (`attendance_id`,`id`);--> statement-breakpoint
CREATE INDEX `location_logs_user_recorded_idx` ON `location_logs` (`user_id`,`recorded_at`);--> statement-breakpoint
CREATE INDEX `work_order_photos_wo_type_idx` ON `work_order_photos` (`work_order_id`,`type`);--> statement-breakpoint
CREATE INDEX `work_order_photos_storage_key_idx` ON `work_order_photos` (`storage_key`);--> statement-breakpoint
CREATE INDEX `work_orders_branch_status_payment_idx` ON `work_orders` (`branch_id`,`work_status`,`payment_status`,`total_amount`);--> statement-breakpoint
CREATE INDEX `work_orders_branch_status_id_idx` ON `work_orders` (`branch_id`,`work_status`,`id`);--> statement-breakpoint
CREATE INDEX `work_orders_branch_status_completed_idx` ON `work_orders` (`branch_id`,`work_status`,`completed_at`);--> statement-breakpoint
CREATE INDEX `work_orders_branch_id_idx` ON `work_orders` (`branch_id`,`id`);--> statement-breakpoint
CREATE INDEX `work_orders_assigned_status_completed_idx` ON `work_orders` (`assigned_to`,`work_status`,`completed_at`);--> statement-breakpoint
CREATE INDEX `work_orders_client_id_idx` ON `work_orders` (`client_id`,`id`);--> statement-breakpoint
CREATE INDEX `work_orders_closing_id_idx` ON `work_orders` (`closing_id`);