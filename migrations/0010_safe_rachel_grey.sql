CREATE TABLE `gateway_access` (
	`gateway_id` text NOT NULL,
	`key_id` text NOT NULL,
	PRIMARY KEY(`gateway_id`, `key_id`),
	FOREIGN KEY (`gateway_id`) REFERENCES `gateways`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`key_id`) REFERENCES `gateway_keys`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gateway_access_reverse` ON `gateway_access` (`key_id`);--> statement-breakpoint
CREATE TABLE `gateway_endpoints` (
	`gateway_id` text NOT NULL,
	`endpoint_id` text NOT NULL,
	PRIMARY KEY(`gateway_id`, `endpoint_id`),
	FOREIGN KEY (`gateway_id`) REFERENCES `gateways`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`endpoint_id`) REFERENCES `integrations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gateway_endpoints_reverse` ON `gateway_endpoints` (`endpoint_id`);--> statement-breakpoint
CREATE TABLE `gateways` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gateways_slug_unique` ON `gateways` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `gateways_name_idx` ON `gateways` (`team_id`,lower("name"));--> statement-breakpoint
DROP INDEX `integrations_route_idx`;--> statement-breakpoint
CREATE INDEX `integrations_route_lookup` ON `integrations` (`team_id`,`route_path`) WHERE "integrations"."route_path" is not null;--> statement-breakpoint
ALTER TABLE `team_domains` ADD `gateway_id` text REFERENCES gateways(id);
--> statement-breakpoint
INSERT INTO gateways SELECT 'gw_' || substr(id,4), id, slug, 'Default', created_at FROM teams;
--> statement-breakpoint
INSERT INTO gateway_endpoints SELECT 'gw_' || substr(team_id,4), id FROM integrations;
--> statement-breakpoint
INSERT INTO gateway_access SELECT 'gw_' || substr(team_id,4), id FROM gateway_keys;
--> statement-breakpoint
UPDATE team_domains SET gateway_id = 'gw_' || substr(team_id,4);
--> statement-breakpoint
CREATE TRIGGER default_gateway AFTER INSERT ON teams BEGIN
 INSERT INTO gateways(id,team_id,slug,name,created_at) VALUES('gw_' || substr(NEW.id,4), NEW.id, NEW.slug, 'Default', NEW.created_at);
END;
--> statement-breakpoint
CREATE TRIGGER default_slug AFTER UPDATE OF slug ON teams BEGIN
 UPDATE gateways SET slug=NEW.slug WHERE id='gw_' || substr(NEW.id,4);
END;
--> statement-breakpoint
CREATE TRIGGER default_domain AFTER INSERT ON team_domains WHEN NEW.gateway_id IS NULL BEGIN
 UPDATE team_domains SET gateway_id='gw_' || substr(NEW.team_id,4) WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER default_endpoint AFTER INSERT ON integrations BEGIN
 INSERT INTO gateway_endpoints VALUES('gw_' || substr(NEW.team_id,4), NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER default_access AFTER INSERT ON gateway_keys BEGIN
 INSERT INTO gateway_access VALUES('gw_' || substr(NEW.team_id,4), NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER valid_key_link BEFORE INSERT ON gateway_access BEGIN
 SELECT RAISE(ABORT,'Invalid gateway assignment') WHERE NOT EXISTS (
 SELECT 1 FROM gateway_keys k JOIN gateways g ON g.team_id=k.team_id WHERE g.id=NEW.gateway_id AND k.id=NEW.key_id);
END;
--> statement-breakpoint
CREATE TRIGGER valid_endpoint_link BEFORE INSERT ON gateway_endpoints BEGIN
 SELECT RAISE(ABORT,'Invalid gateway assignment') WHERE NOT EXISTS (
 SELECT 1 FROM integrations i JOIN gateways g ON g.team_id=i.team_id WHERE g.id=NEW.gateway_id AND i.id=NEW.endpoint_id);
 SELECT RAISE(ABORT,'Gateway route conflict') WHERE EXISTS (
 SELECT 1 FROM integrations a JOIN integrations b ON a.team_id=b.team_id AND a.route_path=b.route_path
 JOIN gateway_endpoints e ON b.id=e.endpoint_id
 WHERE a.id=NEW.endpoint_id AND b.id<>a.id AND e.gateway_id=NEW.gateway_id
 AND (a.route_method=b.route_method OR a.route_method='ANY' OR b.route_method='ANY'));
END;
--> statement-breakpoint
CREATE TRIGGER valid_endpoint_edit BEFORE UPDATE OF route_path, route_method ON integrations BEGIN
 SELECT RAISE(ABORT,'Gateway route conflict') WHERE EXISTS (
 SELECT 1 FROM gateway_endpoints a JOIN gateway_endpoints b ON a.gateway_id=b.gateway_id
 JOIN integrations i ON b.endpoint_id=i.id WHERE a.endpoint_id=NEW.id AND i.id<>NEW.id
 AND i.route_path=NEW.route_path AND (i.route_method=NEW.route_method OR i.route_method='ANY' OR NEW.route_method='ANY'));
END;
