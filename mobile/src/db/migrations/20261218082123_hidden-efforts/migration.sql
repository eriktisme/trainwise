ALTER TABLE `activities` ADD `hidden_efforts` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `hidden_efforts` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
-- An effort hidden on another phone came without saying so, so the next Update starts over and brings each Activity again.
UPDATE `update_state` SET `cursor` = NULL;
