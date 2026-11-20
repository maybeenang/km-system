ALTER TABLE `expenses` ADD `closing_client_name` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `closing_showroom_name` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `closing_plate_number` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `closing_vehicle_info` text;--> statement-breakpoint
ALTER TABLE `monthly_closings` ADD `branch_name_snapshot` text;--> statement-breakpoint
ALTER TABLE `monthly_closings` ADD `detail_snapshot_version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `work_orders` ADD `closing_payment_status` text;--> statement-breakpoint
UPDATE monthly_closings SET branch_name_snapshot = (SELECT name FROM branches WHERE id = monthly_closings.branch_id);
--> statement-breakpoint
UPDATE expenses SET
  closing_client_name = (SELECT c.name FROM work_orders w JOIN clients c ON c.id = w.client_id WHERE w.id = expenses.work_order_id),
  closing_showroom_name = (SELECT c.showroom_name FROM work_orders w JOIN clients c ON c.id = w.client_id WHERE w.id = expenses.work_order_id),
  closing_plate_number = (SELECT w.plate_number FROM work_orders w WHERE w.id = expenses.work_order_id),
  closing_vehicle_info = (SELECT w.vehicle_info FROM work_orders w WHERE w.id = expenses.work_order_id)
WHERE closing_id IS NOT NULL;
