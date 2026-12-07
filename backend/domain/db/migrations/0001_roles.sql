-- Assumes the owner runs every migration: only the login that made a role may change it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_api') THEN
    CREATE ROLE trainwise_api NOLOGIN NOBYPASSRLS;
  END IF;
  -- Made locally, with its password, by local-worker-login.sql before any migration.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_worker') THEN
    CREATE ROLE trainwise_worker LOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
GRANT trainwise_api TO trainwise_worker;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
