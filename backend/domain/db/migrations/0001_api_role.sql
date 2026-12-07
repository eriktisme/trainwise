-- The role every API request's transaction runs as (see domain/db/access.ts).
-- It cannot log in and does not bypass row-level security, so whatever login
-- the Worker's connection uses, a request's queries see only its own rows.
-- Roles belong to the whole server, so a database that already has it keeps it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_api') THEN
    CREATE ROLE trainwise_api NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- The login that runs migrations, and that the Worker connects as, may take the
-- role for a transaction. Since Postgres 16 a role's creator gets only the
-- right to administer it, not to take it, so this grant is needed.
GRANT trainwise_api TO CURRENT_USER;
