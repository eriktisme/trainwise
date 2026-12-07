CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`sport` text NOT NULL,
	`name` text NOT NULL,
	`started_at` integer NOT NULL,
	`duration_seconds` integer NOT NULL,
	`distance_meters` real
);
--> statement-breakpoint
CREATE INDEX `activities_started_at` ON `activities` (`started_at`);--> statement-breakpoint
CREATE TABLE `update_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`cursor` text,
	`updated_at` integer,
	`failure` text,
	CONSTRAINT "update_state_one_row" CHECK("update_state"."id" = 1)
);
