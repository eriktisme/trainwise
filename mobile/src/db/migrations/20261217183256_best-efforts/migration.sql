ALTER TABLE `activities` ADD `best_efforts` text;--> statement-breakpoint
ALTER TABLE `activities` ADD `power_curve` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `best_efforts` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `power_curve` text;--> statement-breakpoint
-- Activities the phone already holds came without their Best Efforts, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;