-- planning/README.md, "Forecasts": changing a Goal Event changes its course too.
GRANT UPDATE (climbing_meters) ON planning.goal_events TO trainwise_api;
--> statement-breakpoint
-- athletes/README.md, "Thresholds": the Athlete's weight is mirrored beside the Thresholds, by the same role.
GRANT UPDATE (weight_kilograms) ON athletes.athlete_profiles TO trainwise_mirror;
