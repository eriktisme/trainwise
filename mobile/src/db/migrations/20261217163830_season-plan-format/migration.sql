-- A Version the phone already holds keeps a null format, which it names as 0, so the next Update sends it again in the format TrainWise sends now.
ALTER TABLE `confirmed_season_plan_versions` ADD `format` integer;--> statement-breakpoint
ALTER TABLE `season_plan_versions` ADD `format` integer;