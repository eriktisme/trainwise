ALTER TABLE `activities` ADD `time_in_zones` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `time_in_zones` text;--> statement-breakpoint
-- Activities the phone already holds came without their time in zones, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;
