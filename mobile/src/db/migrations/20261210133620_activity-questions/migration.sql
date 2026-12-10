ALTER TABLE `activities` ADD `question` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `question` text;--> statement-breakpoint
-- Activities the phone already holds came without their question, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;
