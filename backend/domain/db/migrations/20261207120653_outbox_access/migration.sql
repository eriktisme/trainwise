-- backend/README.md, "Background work", says why each role holds what it does.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_relay') THEN
    CREATE ROLE trainwise_relay NOLOGIN NOBYPASSRLS;
  END IF;
  -- Made locally, with its password, by local-worker-login.sql before any migration.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_jobs_worker') THEN
    CREATE ROLE trainwise_jobs_worker LOGIN NOBYPASSRLS NOINHERIT;
  END IF;
END
$$;
--> statement-breakpoint
-- Not inherited: the login holds nothing until a transaction sets the one role it needs.
GRANT trainwise_relay TO trainwise_jobs_worker WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
GRANT USAGE ON SCHEMA outbox TO trainwise_api, trainwise_relay;
--> statement-breakpoint
-- A request only adds waiting messages, in the same transaction as the change they announce.
GRANT INSERT (id, athlete_id, type, payload) ON outbox.messages TO trainwise_api;
--> statement-breakpoint
CREATE POLICY messages_insert ON outbox.messages FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT, DELETE ON outbox.messages TO trainwise_relay;
--> statement-breakpoint
GRANT UPDATE (relayed_at, dead_at) ON outbox.messages TO trainwise_relay;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON outbox.handled_messages TO trainwise_relay;
--> statement-breakpoint
GRANT UPDATE (duplicates) ON outbox.handled_messages TO trainwise_relay;
--> statement-breakpoint
-- The relay moves every Athlete's messages, Synthetic Athletes' too, and reads no other schema.
CREATE POLICY messages_relay ON outbox.messages FOR ALL TO trainwise_relay
  USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY handled_messages_relay ON outbox.handled_messages FOR ALL TO trainwise_relay
  USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE outbox.messages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE outbox.handled_messages FORCE ROW LEVEL SECURITY;
