CREATE TABLE `confirmed_not_planned` (
	`draft_id` text PRIMARY KEY,
	`declined_at` integer NOT NULL,
	`changes` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `not_planned` (
	`draft_id` text PRIMARY KEY,
	`declined_at` integer NOT NULL,
	`changes` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `confirmed_season_plan_versions` ADD `changes` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `season_plan_versions` ADD `changes` text DEFAULT '[]' NOT NULL;