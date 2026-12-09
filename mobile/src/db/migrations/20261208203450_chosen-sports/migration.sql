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
--> statement-breakpoint
-- A phone upgraded to this build has never heard whether the Athlete chose their Sports, so it counts as not caught up yet: setup asks only once the next Update says TrainWise holds no choice, and a form waits for the choice rather than guessing over it.
UPDATE `update_state` SET `updated_at` = NULL;
