CREATE TABLE `confirmed_threshold_proposals` (
	`id` text PRIMARY KEY,
	`sport` text NOT NULL,
	`measure` text NOT NULL,
	`current` real NOT NULL,
	`proposed` real NOT NULL,
	`confidence` text NOT NULL,
	`evidence` text NOT NULL,
	`zones` text NOT NULL,
	`workout_ids` text NOT NULL,
	`provider` text NOT NULL,
	`answer` text
);
--> statement-breakpoint
CREATE TABLE `threshold_proposals` (
	`id` text PRIMARY KEY,
	`sport` text NOT NULL,
	`measure` text NOT NULL,
	`current` real NOT NULL,
	`proposed` real NOT NULL,
	`confidence` text NOT NULL,
	`evidence` text NOT NULL,
	`zones` text NOT NULL,
	`workout_ids` text NOT NULL,
	`provider` text NOT NULL,
	`answer` text
);
--> statement-breakpoint
CREATE TABLE `threshold_reminders` (
	`proposal_id` text PRIMARY KEY,
	`command_id` text NOT NULL,
	`sport` text NOT NULL,
	`measure` text NOT NULL,
	`current` real NOT NULL,
	`proposed` real NOT NULL,
	`provider` text NOT NULL,
	`approved_at` integer NOT NULL
);
