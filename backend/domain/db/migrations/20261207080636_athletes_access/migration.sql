-- The search_path is fixed so a caller cannot swap the table this reads.
CREATE FUNCTION athletes.current_athlete_id() RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT id FROM athletes.athletes
    WHERE user_id = nullif(current_setting('app.user_id', true), '')
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION athletes.current_athlete_id() FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes TO trainwise_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.current_athlete_id() TO trainwise_api;
--> statement-breakpoint
GRANT SELECT, INSERT ON athletes.athletes, athletes.athlete_profiles TO trainwise_api;
--> statement-breakpoint
-- CURRENT_USER, the owner, is who current_athlete_id() runs as.
CREATE POLICY athletes_select ON athletes.athletes FOR SELECT TO trainwise_api, CURRENT_USER
  USING (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
CREATE POLICY athletes_insert ON athletes.athletes FOR INSERT TO trainwise_api
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
CREATE POLICY athlete_profiles_select ON athletes.athlete_profiles FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY athlete_profiles_insert ON athletes.athlete_profiles FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE athletes.athletes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE athletes.athlete_profiles FORCE ROW LEVEL SECURITY;
