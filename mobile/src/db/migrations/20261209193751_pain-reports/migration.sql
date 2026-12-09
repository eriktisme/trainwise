CREATE TABLE `confirmed_pain_reports` (
	`id` text PRIMARY KEY,
	`reported_on` text NOT NULL,
	`area` text NOT NULL,
	`severity` text NOT NULL,
	`changes_movement` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pain_reports` (
	`id` text PRIMARY KEY,
	`reported_on` text NOT NULL,
	`area` text NOT NULL,
	`severity` text NOT NULL,
	`changes_movement` integer NOT NULL
);
