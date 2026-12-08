CREATE TABLE `missed_workouts` (
	`workout_id` text PRIMARY KEY,
	`date` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workout_deliveries` (
	`workout_id` text PRIMARY KEY,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`failure` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `activities` ADD `match` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `match` text;--> statement-breakpoint
-- Activities the phone already holds came without what they matched, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;