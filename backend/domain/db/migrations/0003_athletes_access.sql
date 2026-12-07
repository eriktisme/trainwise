-- Row-level security for the athletes schema: who the signed-in Athlete is,
-- what the API may do, and which rows it sees. Every context's schema gets a
-- migration like this one after its tables; backend/README.md has the pattern.

-- The signed-in Athlete, derived in the database from the signed-in User, so a
-- policy never trusts an Athlete ID the code chose. It runs as its owner, the
-- login that ran this migration, to read athletes.athletes past the policies
-- below, and with a fixed search_path so no caller can swap the table it reads.
-- Policies in other contexts' schemas call it too.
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
-- Only what the code does: an Athlete is added and read, never changed, so no
-- request can move its Athlete to another User.
GRANT SELECT, INSERT ON athletes.athletes, athletes.athlete_profiles TO trainwise_api;
--> statement-breakpoint
-- Where a User becomes an Athlete, the one table matched by its User.
CREATE POLICY athletes_select ON athletes.athletes FOR SELECT TO trainwise_api
  USING (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
CREATE POLICY athletes_insert ON athletes.athletes FOR INSERT TO trainwise_api
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
-- Lets current_athlete_id(), which runs as this login, find the signed-in
-- User's Athlete even where the login does not bypass row-level security.
CREATE POLICY athletes_resolve ON athletes.athletes FOR SELECT TO CURRENT_USER
  USING (user_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
-- The pattern every table with athlete_id copies, in any context's schema.
CREATE POLICY athlete_profiles_select ON athletes.athlete_profiles FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY athlete_profiles_insert ON athletes.athlete_profiles FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Policies apply to the tables' owner too, unless it bypasses row-level
-- security outright, as a superuser does.
ALTER TABLE athletes.athletes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE athletes.athlete_profiles FORCE ROW LEVEL SECURITY;
