-- The database roles behind row-level security; backend/README.md explains them.
--
-- trainwise_api holds what the API may do: the grants, and the policies that
-- name it. It cannot log in.
--
-- trainwise_worker is the login the API Worker connects as. It owns no table,
-- does not bypass row-level security, and inherits trainwise_api, so every
-- query it runs, inside a request's transaction or not, is held to the
-- policies. It is made here without a password, which alchemy.run.ts sets on
-- deploy; locally Postgres makes it, with one, before any migration runs
-- (domain/db/local-worker-login.sql), so it may already exist.
--
-- Roles belong to the whole server, so a database that already has them keeps
-- them. This assumes one login, the owner, runs every migration: it creates the
-- roles and so administers them. A different login could not change them.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_api') THEN
    CREATE ROLE trainwise_api NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_worker') THEN
    CREATE ROLE trainwise_worker LOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
GRANT trainwise_api TO trainwise_worker;
