CREATE TABLE `apple_health` (
	`id` integer PRIMARY KEY,
	`on` integer NOT NULL,
	`since` integer NOT NULL,
	CONSTRAINT "apple_health_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `apple_health_sent` (
	`day` text NOT NULL,
	`measure` text NOT NULL,
	`value` real NOT NULL,
	`accepted` integer NOT NULL,
	CONSTRAINT `apple_health_sent_pk` PRIMARY KEY(`day`, `measure`)
);
