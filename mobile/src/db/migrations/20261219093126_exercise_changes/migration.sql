CREATE TABLE `confirmed_exercise_changes` (
	`workout_id` text PRIMARY KEY,
	`base` text NOT NULL,
	`edits` text NOT NULL,
	`changed` text NOT NULL,
	`training_load` real NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `exercise_changes` (
	`workout_id` text PRIMARY KEY,
	`base` text NOT NULL,
	`edits` text NOT NULL,
	`changed` text NOT NULL,
	`training_load` real NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `exercise_list` (
	`id` integer PRIMARY KEY,
	`read_at` text NOT NULL,
	`exercises` text NOT NULL,
	CONSTRAINT "exercise_list_one_row" CHECK("id" = 1)
);
