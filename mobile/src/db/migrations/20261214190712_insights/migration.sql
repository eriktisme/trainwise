CREATE TABLE `confirmed_insights` (
	`id` text PRIMARY KEY,
	`kind` text NOT NULL,
	`reason` text NOT NULL,
	`suggests` text,
	`raised_on` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `insights` (
	`id` text PRIMARY KEY,
	`kind` text NOT NULL,
	`reason` text NOT NULL,
	`suggests` text,
	`raised_on` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `coach_settings` ADD `notify_insights` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `confirmed_coach_settings` ADD `notify_insights` integer DEFAULT true NOT NULL;