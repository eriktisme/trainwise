-- No login yet: the jobs Worker's comes with that Worker. backend/README.md, "Looking across athletes".
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_jobs') THEN
    CREATE ROLE trainwise_jobs NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- SECURITY INVOKER, so athletes_across filters it too; no SET, so Postgres can inline it.
CREATE FUNCTION athletes.real_athlete_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE
  AS $$
    SELECT id FROM athletes.athletes WHERE NOT synthetic
  $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes TO trainwise_jobs;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.real_athlete_ids() TO trainwise_jobs;
--> statement-breakpoint
GRANT SELECT ON athletes.athletes TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY athletes_across ON athletes.athletes FOR SELECT TO trainwise_jobs
  USING (NOT synthetic);
