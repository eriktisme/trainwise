CREATE TABLE `confirmed_season_plan_versions` (
	`id` text PRIMARY KEY,
	`based_on_id` text,
	`drafted_at` integer NOT NULL,
	`approved` integer NOT NULL,
	`approved_at` integer,
	`starts_on` text NOT NULL,
	`phases` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `season_plan_versions` (
	`id` text PRIMARY KEY,
	`based_on_id` text,
	`drafted_at` integer NOT NULL,
	`approved` integer NOT NULL,
	`approved_at` integer,
	`starts_on` text NOT NULL,
	`phases` text NOT NULL
);
