CREATE TABLE `connection_states` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`result` text,
	`error` text,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `connection_tokens` (
	`connection_id` text PRIMARY KEY NOT NULL,
	`access_token_enc` text NOT NULL,
	`refresh_token_enc` text,
	`token_type` text DEFAULT 'Bearer' NOT NULL,
	`access_expires_at` integer NOT NULL,
	`refreshed_at` integer NOT NULL,
	`refresh_failures` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`key_version` integer NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `connection_tokens_expiry_idx` ON `connection_tokens` (`access_expires_at`);--> statement-breakpoint
CREATE TABLE `connections` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`provider` text NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`client_id` text,
	`client_secret_enc` text,
	`provider_config` text,
	`account_user_id` text,
	`account_name` text,
	`account_email` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`connected_at` integer,
	`last_used_at` integer,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `connections_team_idx` ON `connections` (`team_id`);--> statement-breakpoint
ALTER TABLE `integrations` ADD `upstream_url` text;--> statement-breakpoint
ALTER TABLE `integrations` ADD `connection_id` text REFERENCES connections(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `integrations` ADD `route_method` text DEFAULT 'ANY' NOT NULL;--> statement-breakpoint
ALTER TABLE `integrations` ADD `route_path` text;--> statement-breakpoint
ALTER TABLE `integrations` ADD `timeout_seconds` integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE `integrations` ADD `rate_limit_per_minute` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `integrations` ADD `allowed_origins` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `integrations` ADD `log_requests` integer DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `integrations_connection_idx` ON `integrations` (`connection_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `integrations_route_idx` ON `integrations` (`team_id`,`route_method`,`route_path`) WHERE "integrations"."route_path" is not null;
--> statement-breakpoint
-- Endpoints that existed before connections: the credentials move to a connection with the SAME id, so callback URLs registered at providers,
-- the token Durable Objects and the saved sign-ins keep working. Endpoints without any credentials get no connection.
INSERT INTO `connections` (`id`, `team_id`, `provider`, `name`, `status`, `client_id`, `client_secret_enc`, `provider_config`, `account_user_id`, `account_name`, `account_email`, `created_by`, `created_at`, `updated_at`, `connected_at`, `last_used_at`)
SELECT `id`, `team_id`, `provider`, `name`, CASE WHEN `status` = 'disabled' THEN 'ready' ELSE `status` END, `client_id`, `client_secret_enc`, `provider_config`, `account_user_id`, `account_name`, `account_email`, `created_by`, `created_at`, `updated_at`, `connected_at`, `last_used_at`
FROM `integrations` WHERE `client_id` IS NOT NULL OR `client_secret_enc` IS NOT NULL OR `provider_config` IS NOT NULL;--> statement-breakpoint
UPDATE `integrations` SET
  `connection_id` = CASE WHEN `client_id` IS NOT NULL OR `client_secret_enc` IS NOT NULL OR `provider_config` IS NOT NULL THEN `id` END,
  `upstream_url` = NULLIF(json_extract(`provider_config`, '$.apiBaseUrl'), ''),
  `timeout_seconds` = 120;--> statement-breakpoint
INSERT INTO `connection_tokens` (`connection_id`, `access_token_enc`, `refresh_token_enc`, `token_type`, `access_expires_at`, `refreshed_at`, `refresh_failures`, `last_error`, `key_version`)
SELECT `integration_id`, `access_token_enc`, `refresh_token_enc`, `token_type`, `access_expires_at`, `refreshed_at`, `refresh_failures`, `last_error`, `key_version` FROM `oauth_tokens`;
