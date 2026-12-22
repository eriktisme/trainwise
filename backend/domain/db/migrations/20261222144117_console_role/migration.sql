-- The support console's own login. backend/README.md, "The console, one Athlete at a time".
DO $$
BEGIN
  -- Made locally, with its password, by local-worker-login.sql before any migration.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_console') THEN
    CREATE ROLE trainwise_console LOGIN NOBYPASSRLS NOINHERIT;
  END IF;
END
$$;
--> statement-breakpoint
-- The Athlete the operator named for this transaction. It trusts that name, so no other role may call it.
CREATE FUNCTION athletes.console_athlete_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$
    SELECT nullif(current_setting('app.console_athlete_id', true), '')::uuid
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION athletes.console_athlete_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.console_athlete_id() TO trainwise_console;
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (id, user_id, synthetic, created_at) ON athletes.athletes TO trainwise_console;
--> statement-breakpoint
-- By User only while no Athlete is named, so the two settings never admit two; lookAt then names the Athlete it found.
CREATE POLICY athletes_console ON athletes.athletes FOR SELECT TO trainwise_console
  USING (
    id = (SELECT athletes.console_athlete_id())
    OR (
      (SELECT athletes.console_athlete_id()) IS NULL
      AND user_id = nullif(current_setting('app.console_user_id', true), '')
    )
  );
