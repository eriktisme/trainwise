CREATE TABLE `coach_turns` (
	`id` text PRIMARY KEY,
	`conversation_id` text NOT NULL,
	`asked_at` integer NOT NULL,
	`question` text NOT NULL,
	`answer` text DEFAULT '' NOT NULL,
	`outcome` text,
	`tools` text NOT NULL,
	`proposal_ids` text NOT NULL,
	`resumes_on` text
);
--> statement-breakpoint
CREATE TABLE `dev_settings` (
	`id` integer PRIMARY KEY,
	`coach_tab` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coach_turns_conversation` ON `coach_turns` (`conversation_id`,`asked_at`);