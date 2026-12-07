CREATE TABLE `availability` (
	`id` integer PRIMARY KEY,
	`hours_per_week` real NOT NULL,
	`preferred_days` text NOT NULL,
	`double_days` text NOT NULL,
	`gym_access` integer NOT NULL,
	CONSTRAINT "availability_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `confirmed_availability` (
	`id` integer PRIMARY KEY,
	`hours_per_week` real NOT NULL,
	`preferred_days` text NOT NULL,
	`double_days` text NOT NULL,
	`gym_access` integer NOT NULL,
	CONSTRAINT "confirmed_availability_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `confirmed_interruptions` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`starts_on` text NOT NULL,
	`ends_on` text,
	`restriction` text,
	`ease_back` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `interruptions` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`starts_on` text NOT NULL,
	`ends_on` text,
	`restriction` text,
	`ease_back` integer DEFAULT false NOT NULL
);
