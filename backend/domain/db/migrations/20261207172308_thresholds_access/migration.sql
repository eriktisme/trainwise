-- athletes/README.md, "Thresholds and Zones", says why only this role may write them.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_mirror') THEN
    CREATE ROLE trainwise_mirror NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- Not inherited, like trainwise_api and trainwise_jobs: mirrorThresholds takes it for the write alone.
GRANT trainwise_mirror TO trainwise_jobs_worker WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
-- Signing in adds the Profile by its ID alone, so a request can never insert a Threshold with it.
REVOKE INSERT ON athletes.athlete_profiles FROM trainwise_api;
--> statement-breakpoint
GRANT INSERT (athlete_id) ON athletes.athlete_profiles TO trainwise_api;
--> statement-breakpoint
-- A request reads the Thresholds and never writes them.
GRANT SELECT ON athletes.sport_thresholds TO trainwise_api;
--> statement-breakpoint
CREATE POLICY sport_thresholds_select ON athletes.sport_thresholds FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes TO trainwise_mirror;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.current_athlete_id() TO trainwise_mirror;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON athletes.sport_thresholds TO trainwise_mirror;
--> statement-breakpoint
CREATE POLICY sport_thresholds_mirror_select ON athletes.sport_thresholds FOR SELECT TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY sport_thresholds_mirror_insert ON athletes.sport_thresholds FOR INSERT TO trainwise_mirror
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY sport_thresholds_mirror_update ON athletes.sport_thresholds FOR UPDATE TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY sport_thresholds_mirror_delete ON athletes.sport_thresholds FOR DELETE TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Only the columns a mirror writes, and the ID it finds the row by.
GRANT SELECT (athlete_id), UPDATE (resting_heart_rate, thresholds_mirrored_at) ON athletes.athlete_profiles TO trainwise_mirror;
--> statement-breakpoint
CREATE POLICY athlete_profiles_mirror_select ON athletes.athlete_profiles FOR SELECT TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY athlete_profiles_mirror_update ON athletes.athlete_profiles FOR UPDATE TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- The nightly run finds who is connected, never a token. providers/README.md, "Background jobs".
GRANT SELECT (athlete_id, provider) ON providers.connections TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY connections_across ON providers.connections FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
--> statement-breakpoint
ALTER TABLE athletes.sport_thresholds FORCE ROW LEVEL SECURITY;
