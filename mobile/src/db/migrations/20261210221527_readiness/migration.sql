CREATE TABLE `readiness` (
	`id` integer PRIMARY KEY,
	`day` text NOT NULL,
	`worked_out_at` integer NOT NULL,
	`judgement` text,
	`reasons` text NOT NULL,
	`parts` text NOT NULL,
	CONSTRAINT "readiness_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `wellness_days` (
	`day` text PRIMARY KEY,
	`values` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `dev_settings` ADD `readiness` integer DEFAULT false NOT NULL;