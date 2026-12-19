CREATE TABLE `team_domains` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`hostname` text NOT NULL,
	`cf_hostname_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`ssl_status` text,
	`errors` text,
	`is_primary` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`checked_at` integer,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_domains_hostname_unique` ON `team_domains` (`hostname`);--> statement-breakpoint
CREATE INDEX `team_domains_team_idx` ON `team_domains` (`team_id`);--> statement-breakpoint
CREATE INDEX `team_domains_status_idx` ON `team_domains` (`status`,`created_at`);--> statement-breakpoint
ALTER TABLE `teams` ADD `slug` text NOT NULL DEFAULT '';--> statement-breakpoint
-- Existing teams get a random 8-character gateway domain label.
UPDATE `teams` SET `slug` = lower(hex(randomblob(4)));--> statement-breakpoint
CREATE UNIQUE INDEX `teams_slug_idx` ON `teams` (`slug`);