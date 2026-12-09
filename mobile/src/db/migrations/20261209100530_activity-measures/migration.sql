ALTER TABLE `activities` ADD `elevation_gain_meters` real;--> statement-breakpoint
ALTER TABLE `activities` ADD `provider` text;--> statement-breakpoint
ALTER TABLE `activities` ADD `device_name` text;--> statement-breakpoint
ALTER TABLE `activities` ADD `best_20_minute_power` real;--> statement-breakpoint
ALTER TABLE `activities` ADD `pace_by_heart_rate` text;--> statement-breakpoint
ALTER TABLE `activities` ADD `effort` integer;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `elevation_gain_meters` real;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `provider` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `device_name` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `best_20_minute_power` real;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `pace_by_heart_rate` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `effort` integer;--> statement-breakpoint
-- Activities the phone already holds came without their climb, source, measures and effort, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;