-- athletes/README.md, "Tracking choice": a Command from the phone changes its own Athlete's choice; athlete_profiles_update already limits it to that row.
GRANT UPDATE (tracking_choice) ON athletes.athlete_profiles TO trainwise_api;
--> statement-breakpoint
-- A job reads the choice before it sends PostHog anything about an Athlete; athlete_profiles_across already leaves Synthetic Athletes out.
GRANT SELECT (tracking_choice) ON athletes.athlete_profiles TO trainwise_jobs;
