CREATE TABLE `confirmed_consents` (
	`id` integer PRIMARY KEY,
	`health_data_wording` integer,
	`coach_agreed` integer,
	`coach_wording` integer,
	`app_use_agreed` integer,
	`app_use_wording` integer,
	CONSTRAINT "confirmed_consents_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `consents` (
	`id` integer PRIMARY KEY,
	`health_data_wording` integer,
	`coach_agreed` integer,
	`coach_wording` integer,
	`app_use_agreed` integer,
	`app_use_wording` integer,
	CONSTRAINT "consents_one_row" CHECK("id" = 1)
);
