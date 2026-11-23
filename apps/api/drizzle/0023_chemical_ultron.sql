ALTER TABLE `branches` ADD `sort_order` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE branches SET sort_order = (SELECT count(*) FROM branches AS other WHERE other.id >= branches.id);
