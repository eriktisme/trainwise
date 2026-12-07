CREATE TABLE `confirmed_goal_events` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`date` text NOT NULL,
	`sport` text NOT NULL,
	`distance_meters` integer NOT NULL,
	`priority` text NOT NULL,
	`minimum_target_seconds` integer,
	`stretch_target_seconds` integer
);
--> statement-breakpoint
CREATE TABLE `goal_events` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`date` text NOT NULL,
	`sport` text NOT NULL,
	`distance_meters` integer NOT NULL,
	`priority` text NOT NULL,
	`minimum_target_seconds` integer,
	`stretch_target_seconds` integer
);
--> statement-breakpoint
CREATE INDEX `goal_events_date` ON `goal_events` (`date`);