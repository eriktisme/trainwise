CREATE TABLE `confirmed_proposals` (
	`id` text PRIMARY KEY,
	`season_plan_id` text NOT NULL,
	`drafted_at` integer NOT NULL,
	`reasons` text NOT NULL,
	`changes` text NOT NULL,
	`exercise_lists` text NOT NULL,
	`steps` text NOT NULL,
	`targets` text NOT NULL,
	`workout_reasons` text,
	`answer` text
);
--> statement-breakpoint
CREATE TABLE `proposals` (
	`id` text PRIMARY KEY,
	`season_plan_id` text NOT NULL,
	`drafted_at` integer NOT NULL,
	`reasons` text NOT NULL,
	`changes` text NOT NULL,
	`exercise_lists` text NOT NULL,
	`steps` text NOT NULL,
	`targets` text NOT NULL,
	`workout_reasons` text,
	`answer` text
);
