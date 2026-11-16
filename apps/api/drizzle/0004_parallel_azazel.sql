CREATE TABLE `storage_blobs` (
	`key` text PRIMARY KEY NOT NULL,
	`mime_type` text NOT NULL,
	`data` text NOT NULL,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
