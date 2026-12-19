ALTER TABLE `audit_events` ADD `source` text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE `audit_events` ADD `integration_id` text;--> statement-breakpoint
CREATE INDEX `audit_events_integration_idx` ON `audit_events` (`team_id`,`integration_id`,`created_at`);--> statement-breakpoint
UPDATE `audit_events` SET `source` = 'system' WHERE `actor_user_id` IS NULL;--> statement-breakpoint
UPDATE `audit_events` SET `integration_id` = `target_id` WHERE `action` LIKE 'integration.%' OR `action` LIKE 'token.%';
