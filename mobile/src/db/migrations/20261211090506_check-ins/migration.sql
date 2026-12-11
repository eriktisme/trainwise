CREATE TABLE `check_ins` (
	`id` integer PRIMARY KEY,
	`day` text NOT NULL,
	`questions` text NOT NULL,
	`doubts` text NOT NULL,
	`answers` text NOT NULL,
	CONSTRAINT "check_ins_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `confirmed_check_ins` (
	`id` integer PRIMARY KEY,
	`day` text NOT NULL,
	`questions` text NOT NULL,
	`doubts` text NOT NULL,
	`answers` text NOT NULL,
	CONSTRAINT "confirmed_check_ins_one_row" CHECK("id" = 1)
);
