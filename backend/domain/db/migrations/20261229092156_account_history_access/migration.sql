-- athletes/README.md, "Account history": each role only adds a row for the Athlete it acts for, and none changes one.
GRANT INSERT ON athletes.account_history TO trainwise_api, trainwise_mirror;
--> statement-breakpoint
CREATE POLICY account_history_insert ON athletes.account_history FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- A subscription's changes are recorded as trainwise_mirror stores the Entitlement.
CREATE POLICY account_history_mirror_insert ON athletes.account_history FOR INSERT TO trainwise_mirror
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id, recorded_at), DELETE ON athletes.account_history TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY account_history_erase_select ON athletes.account_history FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY account_history_erase ON athletes.account_history FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- The nightly run deletes across Athletes, and only what is older than HISTORY_DAYS; change both together.
CREATE POLICY account_history_forget_select ON athletes.account_history FOR SELECT TO trainwise_erasure
  USING (recorded_at < now() - interval '90 days');
--> statement-breakpoint
CREATE POLICY account_history_forget ON athletes.account_history FOR DELETE TO trainwise_erasure
  USING (recorded_at < now() - interval '90 days');
--> statement-breakpoint
ALTER TABLE athletes.account_history FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- What the Timeline tab in the console lists. backend/README.md, "The console, one Athlete at a time".
GRANT SELECT (athlete_id, kind, happened_at, recorded_at, provider, failure, delivery_date) ON athletes.account_history TO trainwise_console;
--> statement-breakpoint
CREATE POLICY account_history_console ON athletes.account_history FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
