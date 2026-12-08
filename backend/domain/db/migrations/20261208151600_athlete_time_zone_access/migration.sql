-- athletes/README.md, "Time zone": a request from the phone changes its own Athlete's zone, and no other column.
GRANT UPDATE (time_zone) ON athletes.athlete_profiles TO trainwise_api;
--> statement-breakpoint
CREATE POLICY athlete_profiles_update ON athletes.athlete_profiles FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- The hourly run asks for matching once an Athlete's day has ended where they are; it reads only their zone.
GRANT SELECT (athlete_id, time_zone) ON athletes.athlete_profiles TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY athlete_profiles_across ON athletes.athlete_profiles FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
