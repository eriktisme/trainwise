ALTER TABLE `activities` ADD `training_load` real;--> statement-breakpoint
ALTER TABLE `activities` ADD `average_heart_rate` real;--> statement-breakpoint
ALTER TABLE `activities` ADD `average_power` real;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `training_load` real;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `average_heart_rate` real;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `average_power` real;--> statement-breakpoint
-- Activities already on the phone came without their load, so the next Update fetches every one again.
UPDATE `update_state` SET `cursor` = NULL;
