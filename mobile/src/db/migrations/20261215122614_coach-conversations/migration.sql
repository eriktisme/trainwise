CREATE TABLE `confirmed_conversations` (
	`id` text PRIMARY KEY,
	`pinned_at` integer,
	`archived_at` integer,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY,
	`pinned_at` integer,
	`archived_at` integer,
	`deleted_at` integer
);
