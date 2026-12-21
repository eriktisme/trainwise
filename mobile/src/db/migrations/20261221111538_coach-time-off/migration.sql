ALTER TABLE `coach_turns` ADD `time_off_drafts` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `coach_turns` ADD `time_off_answers` text DEFAULT '{}' NOT NULL;