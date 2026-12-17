CREATE TABLE `weekly_review` (
	`one` integer PRIMARY KEY,
	`id` text NOT NULL,
	`week_of` text NOT NULL,
	`kept` integer NOT NULL,
	`planned_load` integer NOT NULL,
	`done_load` integer NOT NULL,
	`phase` text,
	`wins` text NOT NULL,
	`forecasts` text NOT NULL,
	`ahead` text NOT NULL,
	CONSTRAINT "weekly_review_one_row" CHECK("one" = 1)
);
