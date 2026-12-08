ALTER TABLE `activities` ADD `workout_id` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `workout_id` text;--> statement-breakpoint
-- Activities the phone already holds came without their Match, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;
