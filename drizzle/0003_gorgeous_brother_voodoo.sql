CREATE TABLE `cricket_sync_queue` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`method` text NOT NULL,
	`path` text NOT NULL,
	`entity` text,
	`entity_id` text,
	`payload` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`created_at` integer NOT NULL,
	`synced_at` integer
);
--> statement-breakpoint
CREATE INDEX `cricket_sync_queue_status_idx` ON `cricket_sync_queue` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `cricket_sync_queue_user_idx` ON `cricket_sync_queue` (`user_id`);--> statement-breakpoint
CREATE TABLE `cricket_sync_state` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`device_id` text NOT NULL,
	`last_synced_at` integer,
	`last_attempt_at` integer,
	`status` text DEFAULT 'idle' NOT NULL,
	`message` text,
	`pending_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `cricket_sync_state_user_idx` ON `cricket_sync_state` (`user_id`);--> statement-breakpoint
ALTER TABLE `cricket_audit_logs` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cricket_match_events` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cricket_match_permissions` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cricket_match_players` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cricket_match_teams` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `cricket_audit_logs` SET `updated_at` = `created_at` WHERE `updated_at` = 0;--> statement-breakpoint
UPDATE `cricket_match_events` SET `updated_at` = `created_at` WHERE `updated_at` = 0;--> statement-breakpoint
UPDATE `cricket_match_permissions` SET `updated_at` = `created_at` WHERE `updated_at` = 0;--> statement-breakpoint
UPDATE `cricket_match_players` SET `updated_at` = `created_at` WHERE `updated_at` = 0;--> statement-breakpoint
UPDATE `cricket_match_teams` SET `updated_at` = `created_at` WHERE `updated_at` = 0;