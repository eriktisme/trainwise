ALTER TABLE `activities` ADD `bests_hidden` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `confirmed_activities` ADD `bests_hidden` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- An Activity hidden from Bests on another phone came without saying so, so the next Update starts over and brings each again.
UPDATE `update_state` SET `cursor` = NULL;