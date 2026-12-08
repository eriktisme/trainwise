CREATE TABLE `chosen_sports` (
	`id` integer PRIMARY KEY,
	`sports` text NOT NULL,
	CONSTRAINT "chosen_sports_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `confirmed_chosen_sports` (
	`id` integer PRIMARY KEY,
	`sports` text NOT NULL,
	CONSTRAINT "confirmed_chosen_sports_one_row" CHECK("id" = 1)
);
