CREATE TABLE `entitlement` (
	`id` integer PRIMARY KEY,
	`active` integer NOT NULL,
	`ends_at` integer,
	`kind` text,
	`store` text,
	`renews` integer NOT NULL,
	`had_trial` integer NOT NULL,
	CONSTRAINT "entitlement_one_row" CHECK("id" = 1)
);
