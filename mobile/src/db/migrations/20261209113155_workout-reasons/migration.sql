ALTER TABLE `confirmed_season_plan_versions` ADD `reasons` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `season_plan_versions` ADD `reasons` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
-- Versions the phone already holds came without their Workouts' reasons, and a Version never changes, so the next Update would never bring them; forgetting them makes it send them again.
DELETE FROM `confirmed_season_plan_versions`;--> statement-breakpoint
DELETE FROM `season_plan_versions`;
