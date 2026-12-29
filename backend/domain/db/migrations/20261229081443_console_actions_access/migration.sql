-- domain/console/README.md, "Doing something again": an operator asks for a job that exists, and the check on access reads who has it.
GRANT USAGE ON SCHEMA outbox TO trainwise_console;
--> statement-breakpoint
-- Adds a waiting message and never reads one back.
GRANT INSERT (id, athlete_id, type, payload) ON outbox.messages TO trainwise_console;
--> statement-breakpoint
-- Only for the Athlete the same transaction looks at, and only these jobs, which need nothing told.
CREATE POLICY messages_console_insert ON outbox.messages FOR INSERT TO trainwise_console
  WITH CHECK (
    athlete_id = (SELECT athletes.console_athlete_id())
    AND type IN ('catch up activities', 'deliver workouts', 'read entitlement')
    AND payload = '{}'::jsonb
  );
--> statement-breakpoint
-- What decides access, never the product or when it was read.
GRANT SELECT (athlete_id, active, ends_at, kind, store, billing, renews, had_trial) ON athletes.entitlements TO trainwise_console;
--> statement-breakpoint
CREATE POLICY entitlements_console ON athletes.entitlements FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
