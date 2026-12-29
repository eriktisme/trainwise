-- coaching/README.md, "The Spend Cap": the console raises one Athlete's cap for the current month, and the Coach reads it.
GRANT SELECT ON coaching.spend_cap_raises TO trainwise_api;
--> statement-breakpoint
CREATE POLICY spend_cap_raises_select ON coaching.spend_cap_raises FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id, month, cap_micros, raised_at) ON coaching.spend_cap_raises TO trainwise_console;
--> statement-breakpoint
CREATE POLICY spend_cap_raises_console ON coaching.spend_cap_raises FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
-- Only added, never changed or removed, and the database gives the time.
GRANT INSERT (athlete_id, month, cap_micros) ON coaching.spend_cap_raises TO trainwise_console;
--> statement-breakpoint
-- Only for the Athlete the same transaction looks at, never a Synthetic one, and only the month it is now in UTC.
CREATE POLICY spend_cap_raises_console_insert ON coaching.spend_cap_raises FOR INSERT TO trainwise_console
  WITH CHECK (
    athlete_id = (SELECT athletes.console_athlete_id())
    AND month = date_trunc('month', now() AT TIME ZONE 'UTC')::date
    AND NOT (SELECT synthetic FROM athletes.athletes WHERE id = spend_cap_raises.athlete_id)
  );
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON coaching.spend_cap_raises TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY spend_cap_raises_erase_select ON coaching.spend_cap_raises FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY spend_cap_raises_erase ON coaching.spend_cap_raises FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE coaching.spend_cap_raises FORCE ROW LEVEL SECURITY;
