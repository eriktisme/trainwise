-- What the Activities and Delivery tab in the console reads beyond the checks. backend/README.md, "The console, one Athlete at a time".
GRANT USAGE ON SCHEMA training TO trainwise_console;
--> statement-breakpoint
-- Never its name, which the Athlete may have typed, nor anything their body did, nor the account it came from.
GRANT SELECT (id, athlete_id, sport, started_at, started_on, duration_seconds, provider, created_at) ON training.activities TO trainwise_console;
--> statement-breakpoint
CREATE POLICY activities_console ON training.activities FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
-- Never the comparison, which holds heart rates.
GRANT SELECT (activity_id, athlete_id, status, workout_date) ON training.activity_matches TO trainwise_console;
--> statement-breakpoint
CREATE POLICY activity_matches_console ON training.activity_matches FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
-- The key tells a Goal Event from a Workout, and holds only its day, its place and the Goal Event's ID.
GRANT SELECT (key) ON providers.deliveries TO trainwise_console;
