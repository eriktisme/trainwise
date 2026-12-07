CREATE TABLE `confirmed_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`sport` text NOT NULL,
	`name` text NOT NULL,
	`started_at` integer NOT NULL,
	`duration_seconds` integer NOT NULL,
	`distance_meters` real
);
--> statement-breakpoint
-- Before this, nothing on the phone changed activities but Updates, so they are all confirmed.
INSERT INTO `confirmed_activities` SELECT `id`, `sport`, `name`, `started_at`, `duration_seconds`, `distance_meters` FROM `activities`;
