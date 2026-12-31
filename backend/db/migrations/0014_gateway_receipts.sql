CREATE TABLE `gateway_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`received` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `gateway_receipts_expiry` ON `gateway_receipts` (`received`);