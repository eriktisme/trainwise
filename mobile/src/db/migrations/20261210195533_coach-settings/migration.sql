CREATE TABLE `coach_settings` (
	`id` integer PRIMARY KEY,
	`notify_proposals` integer NOT NULL,
	`notify_questions` integer NOT NULL,
	`daily_reminder` integer NOT NULL,
	`reminder_at` text NOT NULL,
	`quiet_hours` integer NOT NULL,
	`quiet_from` text NOT NULL,
	`quiet_until` text NOT NULL,
	`look_at_activities` integer NOT NULL,
	`prepare_proposals` integer NOT NULL,
	CONSTRAINT "coach_settings_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `confirmed_coach_settings` (
	`id` integer PRIMARY KEY,
	`notify_proposals` integer NOT NULL,
	`notify_questions` integer NOT NULL,
	`daily_reminder` integer NOT NULL,
	`reminder_at` text NOT NULL,
	`quiet_hours` integer NOT NULL,
	`quiet_from` text NOT NULL,
	`quiet_until` text NOT NULL,
	`look_at_activities` integer NOT NULL,
	`prepare_proposals` integer NOT NULL,
	CONSTRAINT "confirmed_coach_settings_one_row" CHECK("id" = 1)
);
