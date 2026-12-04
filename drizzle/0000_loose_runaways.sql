CREATE TABLE `cricket_audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`reason` text,
	`before` text,
	`after` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `cricket_matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_id`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `cricket_audit_logs_match_idx` ON `cricket_audit_logs` (`match_id`);--> statement-breakpoint
CREATE INDEX `cricket_audit_logs_entity_idx` ON `cricket_audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `cricket_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`innings_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`over_number` integer NOT NULL,
	`ball_in_over` integer NOT NULL,
	`striker_id` text NOT NULL,
	`non_striker_id` text NOT NULL,
	`bowler_id` text NOT NULL,
	`batter_runs` integer DEFAULT 0 NOT NULL,
	`boundary_runs` integer DEFAULT 0 NOT NULL,
	`wide_runs` integer DEFAULT 0 NOT NULL,
	`no_ball_runs` integer DEFAULT 0 NOT NULL,
	`bye_runs` integer DEFAULT 0 NOT NULL,
	`leg_bye_runs` integer DEFAULT 0 NOT NULL,
	`penalty_runs` integer DEFAULT 0 NOT NULL,
	`total_runs` integer NOT NULL,
	`is_legal` integer NOT NULL,
	`is_free_hit` integer DEFAULT false NOT NULL,
	`wicket_type` text,
	`dismissed_player_id` text,
	`fielder_id` text,
	`incoming_batter_id` text,
	`wicket_notes` text,
	`is_voided` integer DEFAULT false NOT NULL,
	`void_reason` text,
	`idempotency_key` text NOT NULL,
	`created_by` text,
	`metadata` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `cricket_matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`innings_id`) REFERENCES `cricket_innings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`striker_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`non_striker_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`bowler_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`dismissed_player_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`fielder_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`incoming_batter_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_deliveries_sequence_uq` ON `cricket_deliveries` (`innings_id`,`sequence`);--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_deliveries_idempotency_uq` ON `cricket_deliveries` (`match_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `cricket_deliveries_innings_idx` ON `cricket_deliveries` (`innings_id`,`sequence`);--> statement-breakpoint
CREATE INDEX `cricket_deliveries_match_idx` ON `cricket_deliveries` (`match_id`);--> statement-breakpoint
CREATE TABLE `cricket_innings` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`innings_number` integer NOT NULL,
	`batting_team_id` text NOT NULL,
	`bowling_team_id` text NOT NULL,
	`status` text DEFAULT 'upcoming' NOT NULL,
	`target_runs` integer,
	`max_balls` integer,
	`is_declared` integer DEFAULT false NOT NULL,
	`is_forfeited` integer DEFAULT false NOT NULL,
	`completion_reason` text,
	`total_runs` integer DEFAULT 0 NOT NULL,
	`wickets` integer DEFAULT 0 NOT NULL,
	`legal_balls` integer DEFAULT 0 NOT NULL,
	`opening_striker_id` text,
	`opening_non_striker_id` text,
	`opening_bowler_id` text,
	`current_striker_id` text,
	`current_non_striker_id` text,
	`current_bowler_id` text,
	`started_at` integer,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `cricket_matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`batting_team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`bowling_team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`opening_striker_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`opening_non_striker_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`opening_bowler_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`current_striker_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`current_non_striker_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`current_bowler_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_innings_number_uq` ON `cricket_innings` (`match_id`,`innings_number`);--> statement-breakpoint
CREATE INDEX `cricket_innings_match_idx` ON `cricket_innings` (`match_id`);--> statement-breakpoint
CREATE TABLE `cricket_match_events` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`innings_id` text,
	`type` text NOT NULL,
	`message` text NOT NULL,
	`payload` text,
	`actor_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `cricket_matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`innings_id`) REFERENCES `cricket_innings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_id`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `cricket_match_events_match_idx` ON `cricket_match_events` (`match_id`);--> statement-breakpoint
CREATE TABLE `cricket_match_permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `cricket_matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_match_permissions_uq` ON `cricket_match_permissions` (`match_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `cricket_match_permissions_user_idx` ON `cricket_match_permissions` (`user_id`);--> statement-breakpoint
CREATE TABLE `cricket_match_players` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`team_id` text NOT NULL,
	`player_id` text NOT NULL,
	`name` text NOT NULL,
	`photo_url` text,
	`jersey_number` text,
	`role` text NOT NULL,
	`batting_style` text NOT NULL,
	`bowling_style` text NOT NULL,
	`batting_order` integer DEFAULT 0 NOT NULL,
	`is_captain` integer DEFAULT false NOT NULL,
	`is_wicketkeeper` integer DEFAULT false NOT NULL,
	`is_playing_xi` integer DEFAULT true NOT NULL,
	`is_substitute` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `cricket_matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`player_id`) REFERENCES `cricket_players`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_match_players_player_uq` ON `cricket_match_players` (`match_id`,`player_id`);--> statement-breakpoint
CREATE INDEX `cricket_match_players_match_idx` ON `cricket_match_players` (`match_id`);--> statement-breakpoint
CREATE INDEX `cricket_match_players_team_idx` ON `cricket_match_players` (`match_id`,`team_id`);--> statement-breakpoint
CREATE TABLE `cricket_match_teams` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`team_id` text NOT NULL,
	`side` text NOT NULL,
	`name` text NOT NULL,
	`short_name` text NOT NULL,
	`logo_url` text,
	`primary_color` text NOT NULL,
	`secondary_color` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`match_id`) REFERENCES `cricket_matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_match_teams_side_uq` ON `cricket_match_teams` (`match_id`,`side`);--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_match_teams_team_uq` ON `cricket_match_teams` (`match_id`,`team_id`);--> statement-breakpoint
CREATE INDEX `cricket_match_teams_match_idx` ON `cricket_match_teams` (`match_id`);--> statement-breakpoint
CREATE TABLE `cricket_matches` (
	`id` text PRIMARY KEY NOT NULL,
	`share_code` text NOT NULL,
	`title` text NOT NULL,
	`tournament_name` text,
	`format` text NOT NULL,
	`match_date` text NOT NULL,
	`start_time` text,
	`venue` text NOT NULL,
	`home_team_id` text NOT NULL,
	`away_team_id` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`total_innings` integer NOT NULL,
	`innings_per_team` integer NOT NULL,
	`overs_per_innings` integer,
	`balls_per_over` integer DEFAULT 6 NOT NULL,
	`max_wickets` integer DEFAULT 10 NOT NULL,
	`max_days` integer DEFAULT 1 NOT NULL,
	`rules` text NOT NULL,
	`custom_rules` text,
	`notes` text,
	`toss_winner_team_id` text,
	`toss_decision` text,
	`target_runs` integer,
	`current_innings_number` integer DEFAULT 0 NOT NULL,
	`follow_on_enforced` integer DEFAULT false NOT NULL,
	`result_type` text DEFAULT 'none' NOT NULL,
	`result_text` text,
	`winner_team_id` text,
	`result_recorded_by` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`started_at` integer,
	`completed_at` integer,
	`archived_at` integer,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`home_team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`away_team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`toss_winner_team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`winner_team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`result_recorded_by`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_matches_share_code_uq` ON `cricket_matches` (`share_code`);--> statement-breakpoint
CREATE INDEX `cricket_matches_status_idx` ON `cricket_matches` (`status`);--> statement-breakpoint
CREATE INDEX `cricket_matches_date_idx` ON `cricket_matches` (`match_date`);--> statement-breakpoint
CREATE INDEX `cricket_matches_created_idx` ON `cricket_matches` (`created_at`);--> statement-breakpoint
CREATE TABLE `cricket_players` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text,
	`full_name` text NOT NULL,
	`photo_url` text,
	`jersey_number` text,
	`role` text DEFAULT 'batter' NOT NULL,
	`batting_style` text DEFAULT 'right_hand' NOT NULL,
	`bowling_style` text DEFAULT 'none' NOT NULL,
	`batting_order` integer DEFAULT 0 NOT NULL,
	`is_captain` integer DEFAULT false NOT NULL,
	`is_wicketkeeper` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `cricket_teams`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `cricket_players_team_idx` ON `cricket_players` (`team_id`);--> statement-breakpoint
CREATE INDEX `cricket_players_name_idx` ON `cricket_players` (`full_name`);--> statement-breakpoint
CREATE TABLE `cricket_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_sessions_token_uq` ON `cricket_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `cricket_sessions_user_idx` ON `cricket_sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `cricket_teams` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`short_name` text NOT NULL,
	`logo_url` text,
	`primary_color` text DEFAULT '#B8F34A' NOT NULL,
	`secondary_color` text DEFAULT '#111C2E' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `cricket_users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `cricket_teams_name_idx` ON `cricket_teams` (`name`);--> statement-breakpoint
CREATE TABLE `cricket_users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'scorer' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cricket_users_email_uq` ON `cricket_users` (`email`);