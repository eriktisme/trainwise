CREATE TABLE `confirmed_exercise_marks` (
	`hevy_template_id` text PRIMARY KEY,
	`mark` text NOT NULL,
	`title` text NOT NULL,
	`primary_muscle_group` text NOT NULL,
	`equipment` text NOT NULL,
	`marked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `exercise_marks` (
	`hevy_template_id` text PRIMARY KEY,
	`mark` text NOT NULL,
	`title` text NOT NULL,
	`primary_muscle_group` text NOT NULL,
	`equipment` text NOT NULL,
	`marked_at` integer NOT NULL
);
