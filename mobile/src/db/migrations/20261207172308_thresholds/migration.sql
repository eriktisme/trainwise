CREATE TABLE `athlete_profile` (
	`id` integer PRIMARY KEY,
	`resting_heart_rate` integer,
	`thresholds_mirrored_at` integer NOT NULL,
	CONSTRAINT "athlete_profile_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `sport_thresholds` (
	`sport` text PRIMARY KEY,
	`threshold_pace` real,
	`threshold_power` integer,
	`threshold_heart_rate` integer,
	`max_heart_rate` integer,
	`pace_zones` text NOT NULL,
	`power_zones` text NOT NULL,
	`heart_rate_zones` text NOT NULL,
	`set_at` integer
);
