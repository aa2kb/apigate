CREATE TABLE `identity_hints` (
	`endpoint_id` text NOT NULL,
	`revision` integer NOT NULL,
	`path` text NOT NULL,
	`count` integer NOT NULL,
	`seen` integer NOT NULL,
	PRIMARY KEY(`endpoint_id`, `revision`, `path`),
	FOREIGN KEY (`endpoint_id`) REFERENCES `identity_rules`(`endpoint_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `identity_hint_expiry` ON `identity_hints` (`seen`);--> statement-breakpoint
CREATE TABLE `identity_rules` (
	`endpoint_id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`revision` integer NOT NULL,
	`config` text NOT NULL,
	`history` text NOT NULL,
	`reviewed` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'Pending' NOT NULL,
	FOREIGN KEY (`endpoint_id`) REFERENCES `integrations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `identity_teams` ON `identity_rules` (`team_id`);--> statement-breakpoint
CREATE TABLE `identity_settings` (
	`team_id` text PRIMARY KEY NOT NULL,
	`days` integer DEFAULT 7 NOT NULL,
	`reviewed` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profile_fields` (
	`team_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`endpoint_id` text NOT NULL,
	`field` text NOT NULL,
	`source` text NOT NULL,
	`value_enc` text NOT NULL,
	`at` integer NOT NULL,
	PRIMARY KEY(`team_id`, `profile_id`, `endpoint_id`, `field`),
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`endpoint_id`) REFERENCES `integrations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `profile_expiry` ON `profile_fields` (`at`);--> statement-breakpoint
CREATE TABLE `user_requests` (
	`team_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`request_id` text PRIMARY KEY NOT NULL,
	`endpoint_id` text NOT NULL,
	`gateway_id` text NOT NULL,
	`at` integer NOT NULL,
	`route` text NOT NULL,
	`status` integer NOT NULL,
	`ms` integer NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`endpoint_id`) REFERENCES `integrations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `profile_activity` ON `user_requests` (`team_id`,`profile_id`,`at`);--> statement-breakpoint
CREATE INDEX `activity_expiry` ON `user_requests` (`at`);