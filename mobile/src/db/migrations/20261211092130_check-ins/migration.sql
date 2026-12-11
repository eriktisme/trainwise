CREATE TABLE `check_ins` (
	`id` integer PRIMARY KEY,
	`day` text NOT NULL,
	`questions` text NOT NULL,
	`doubts` text NOT NULL,
	`answers` text NOT NULL,
	CONSTRAINT "check_ins_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `confirmed_check_ins` (
	`id` integer PRIMARY KEY,
	`day` text NOT NULL,
	`questions` text NOT NULL,
	`doubts` text NOT NULL,
	`answers` text NOT NULL,
	CONSTRAINT "confirmed_check_ins_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
ALTER TABLE `coach_settings` ADD `notify_check_ins` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `confirmed_coach_settings` ADD `notify_check_ins` integer DEFAULT true NOT NULL;