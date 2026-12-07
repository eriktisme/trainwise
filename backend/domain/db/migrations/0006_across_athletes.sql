-- What a query across athletes may read: never a Synthetic Athlete's data.
-- backend/README.md explains it under "Looking across athletes".
--
-- trainwise_jobs holds the grants and policies for work that spans athletes,
-- such as a nightly pass over everyone's Activities. It cannot log in: the jobs
-- Worker's login, like trainwise_worker for the API, comes with that Worker.
-- Each of its policies leaves Synthetic Athletes out, so no such query can
-- count them by forgetting a filter.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_jobs') THEN
    CREATE ROLE trainwise_jobs NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- Every real Athlete, for the policies of trainwise_jobs in any context's
-- schema, so they lean on this function rather than on athletes.athletes.
-- It runs as its caller, so the policy below filters it too, and is plain SQL
-- with no SET, so Postgres can fold it into the query that calls it.
CREATE FUNCTION athletes.real_athlete_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE
  AS $$
    SELECT id FROM athletes.athletes WHERE NOT synthetic
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION athletes.real_athlete_ids() FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes TO trainwise_jobs;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.real_athlete_ids() TO trainwise_jobs;
--> statement-breakpoint
GRANT SELECT ON athletes.athletes TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY athletes_across ON athletes.athletes FOR SELECT TO trainwise_jobs
  USING (NOT synthetic);
