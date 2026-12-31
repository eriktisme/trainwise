PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_confirmed_threshold_proposals` (
	`id` text PRIMARY KEY,
	`sport` text NOT NULL,
	`measure` text NOT NULL,
	`current` real,
	`proposed` real NOT NULL,
	`confidence` text NOT NULL,
	`evidence` text NOT NULL,
	`zones` text NOT NULL,
	`workout_ids` text NOT NULL,
	`provider` text NOT NULL,
	`answer` text
);
--> statement-breakpoint
INSERT INTO `__new_confirmed_threshold_proposals`(`id`, `sport`, `measure`, `current`, `proposed`, `confidence`, `evidence`, `zones`, `workout_ids`, `provider`, `answer`) SELECT `id`, `sport`, `measure`, `current`, `proposed`, `confidence`, `evidence`, `zones`, `workout_ids`, `provider`, `answer` FROM `confirmed_threshold_proposals`;--> statement-breakpoint
DROP TABLE `confirmed_threshold_proposals`;--> statement-breakpoint
ALTER TABLE `__new_confirmed_threshold_proposals` RENAME TO `confirmed_threshold_proposals`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_threshold_proposals` (
	`id` text PRIMARY KEY,
	`sport` text NOT NULL,
	`measure` text NOT NULL,
	`current` real,
	`proposed` real NOT NULL,
	`confidence` text NOT NULL,
	`evidence` text NOT NULL,
	`zones` text NOT NULL,
	`workout_ids` text NOT NULL,
	`provider` text NOT NULL,
	`answer` text
);
--> statement-breakpoint
INSERT INTO `__new_threshold_proposals`(`id`, `sport`, `measure`, `current`, `proposed`, `confidence`, `evidence`, `zones`, `workout_ids`, `provider`, `answer`) SELECT `id`, `sport`, `measure`, `current`, `proposed`, `confidence`, `evidence`, `zones`, `workout_ids`, `provider`, `answer` FROM `threshold_proposals`;--> statement-breakpoint
DROP TABLE `threshold_proposals`;--> statement-breakpoint
ALTER TABLE `__new_threshold_proposals` RENAME TO `threshold_proposals`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_threshold_reminders` (
	`proposal_id` text PRIMARY KEY,
	`command_id` text NOT NULL,
	`sport` text NOT NULL,
	`measure` text NOT NULL,
	`current` real,
	`proposed` real NOT NULL,
	`provider` text NOT NULL,
	`approved_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_threshold_reminders`(`proposal_id`, `command_id`, `sport`, `measure`, `current`, `proposed`, `provider`, `approved_at`) SELECT `proposal_id`, `command_id`, `sport`, `measure`, `current`, `proposed`, `provider`, `approved_at` FROM `threshold_reminders`;--> statement-breakpoint
DROP TABLE `threshold_reminders`;--> statement-breakpoint
ALTER TABLE `__new_threshold_reminders` RENAME TO `threshold_reminders`;--> statement-breakpoint
PRAGMA foreign_keys=ON;