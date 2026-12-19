ALTER TABLE `coach_turns` ADD `card` text;--> statement-breakpoint
-- Turns that came before the phone kept cards come again with them.
UPDATE `update_state` SET `cursor` = NULL;
