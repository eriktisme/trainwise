ALTER TABLE `activities` ADD `exercises` text;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `exercises` text;--> statement-breakpoint
-- Strength sessions the phone already holds came without their Exercises, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;
