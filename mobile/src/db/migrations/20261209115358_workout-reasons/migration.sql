-- A Version the phone already holds keeps its plan, so it still opens offline, with its reasons null: the next Update sends it again and fills them in.
ALTER TABLE `confirmed_season_plan_versions` ADD `reasons` text;--> statement-breakpoint
ALTER TABLE `season_plan_versions` ADD `reasons` text;
