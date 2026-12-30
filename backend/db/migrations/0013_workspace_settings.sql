CREATE TABLE `team_branding` (
	`team_id` text PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`custom_colors` integer DEFAULT false NOT NULL,
	`public_header` integer DEFAULT false NOT NULL,
	`accent_color` text DEFAULT '#2563eb' NOT NULL,
	`header_background` text DEFAULT '#171717' NOT NULL,
	`header_text` text DEFAULT '#ffffff' NOT NULL,
	`logo_file` text,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_branding_public_id_unique` ON `team_branding` (`public_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `team_branding_logo_file_unique` ON `team_branding` (`logo_file`);--> statement-breakpoint
ALTER TABLE `gateways` ADD `slug_changed_at` integer;--> statement-breakpoint
ALTER TABLE `gateways` ADD `created_by` text REFERENCES users(id);
--> statement-breakpoint
-- Preserve recent cooldowns and the original creator where recorded.
UPDATE gateways SET
 slug_changed_at = (SELECT MAX(created_at) FROM audit_events
   WHERE team_id=gateways.team_id AND action='domain.slug_changed'
     AND (target_id=gateways.id OR (gateways.id='gw_' || substr(gateways.team_id,4) AND target_id=gateways.team_id))),
 created_by = (SELECT actor_user_id FROM audit_events
   WHERE team_id=gateways.team_id AND action='gateway.created' AND target_id=gateways.id ORDER BY created_at LIMIT 1)
WHERE EXISTS (
 SELECT 1 FROM audit_events
 WHERE team_id=gateways.team_id AND (
   (action='gateway.created' AND target_id=gateways.id)
   OR (action='domain.slug_changed' AND (target_id=gateways.id
     OR (gateways.id='gw_' || substr(gateways.team_id,4) AND target_id=gateways.team_id)))
 )
);
--> statement-breakpoint
-- The original team host and the conditional gateway update commit together.
-- The older default_slug trigger writes the same slug back, so the guard stops recursion.
CREATE TRIGGER mirror_default_gateway_slug AFTER UPDATE OF slug ON gateways
 WHEN NEW.slug <> OLD.slug AND NEW.id='gw_' || substr(NEW.team_id,4) BEGIN
 UPDATE teams SET slug=NEW.slug, updated_at=NEW.slug_changed_at WHERE id=NEW.team_id AND slug<>NEW.slug;
END;
