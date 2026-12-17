CREATE TABLE `confirmed_workout_reviews` (
	`activity_id` text PRIMARY KEY,
	`read_at` integer,
	`dismissed_at` integer
);
--> statement-breakpoint
CREATE TABLE `workout_reviews` (
	`activity_id` text PRIMARY KEY,
	`read_at` integer,
	`dismissed_at` integer
);
--> statement-breakpoint
ALTER TABLE `coach_turns` ADD `activity_id` text;--> statement-breakpoint
-- Workout Reviews the phone already holds came without their Activity, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;
