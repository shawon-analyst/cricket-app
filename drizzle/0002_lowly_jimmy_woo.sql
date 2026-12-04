ALTER TABLE `cricket_players` ADD `created_by` text REFERENCES cricket_users(id);--> statement-breakpoint
CREATE INDEX `cricket_players_created_by_idx` ON `cricket_players` (`created_by`);--> statement-breakpoint
CREATE INDEX `cricket_matches_created_by_idx` ON `cricket_matches` (`created_by`);--> statement-breakpoint
CREATE INDEX `cricket_teams_created_by_idx` ON `cricket_teams` (`created_by`);--> statement-breakpoint
UPDATE `cricket_players` SET `created_by` = (SELECT `created_by` FROM `cricket_teams` WHERE `cricket_teams`.`id` = `cricket_players`.`team_id`) WHERE `created_by` IS NULL;