-- Nothing to trainwise_jobs: no query across athletes needs either table, and an Interruption can be health data.
GRANT SELECT, INSERT ON athletes.availabilities, athletes.interruptions TO trainwise_api;
--> statement-breakpoint
-- UPDATE leaves out the IDs, so no row can move to another Athlete.
GRANT UPDATE (minutes_per_week, preferred_days, double_days, gym_access) ON athletes.availabilities TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (type, starts_on, ends_on, restriction) ON athletes.interruptions TO trainwise_api;
--> statement-breakpoint
CREATE POLICY availabilities_select ON athletes.availabilities FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY availabilities_insert ON athletes.availabilities FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY availabilities_update ON athletes.availabilities FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY interruptions_select ON athletes.interruptions FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY interruptions_insert ON athletes.interruptions FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY interruptions_update ON athletes.interruptions FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE athletes.availabilities FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE athletes.interruptions FORCE ROW LEVEL SECURITY;
