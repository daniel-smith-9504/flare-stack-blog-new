-- Archives an Admin can attach to a Post: ZIP and other archive files, kept
-- in R2 under an `attachments-…` key and served at `/files/{key}`. No table points at
-- them: a Post's attachment block names the download address in its body.
CREATE TABLE `attachments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`url` text NOT NULL,
	`file_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_in_bytes` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attachments_key_unique` ON `attachments` (`key`);
--> statement-breakpoint
CREATE INDEX `created_at_idx_attachments` ON `attachments` (`created_at`);