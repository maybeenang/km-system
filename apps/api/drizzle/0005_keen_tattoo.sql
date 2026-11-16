ALTER TABLE `work_orders` ADD `completed_at` text;
--> statement-breakpoint
UPDATE `work_orders`
SET `completed_at` = (
  SELECT MIN(`created_at`)
  FROM `audit_logs`
  WHERE `entity` = 'work_orders'
    AND `entity_id` = `work_orders`.`id`
    AND json_valid(`payload`)
    AND json_extract(`payload`, '$.workStatus') = 'DONE'
)
WHERE `work_status` = 'DONE';
