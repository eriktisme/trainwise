CREATE TABLE `draft_to_accept` (
	`id` integer PRIMARY KEY,
	`draft_id` text NOT NULL,
	CONSTRAINT "draft_to_accept_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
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
