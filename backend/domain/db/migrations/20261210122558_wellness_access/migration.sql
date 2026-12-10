-- wellness/README.md: a job acting for the Athlete stores, corrects and removes each day's values from a Provider, and moves the watermark of its newest fetch; it never moves a value to another Athlete, day or measure.
GRANT USAGE ON SCHEMA wellness TO trainwise_api;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON wellness.measures TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (account, value, unit, plausible, changed_at) ON wellness.measures TO trainwise_api;
--> statement-breakpoint
CREATE POLICY measures_select ON wellness.measures FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY measures_insert ON wellness.measures FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY measures_update ON wellness.measures FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY measures_delete ON wellness.measures FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE wellness.measures FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT USAGE ON SCHEMA wellness TO trainwise_erasure;
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON wellness.measures TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY measures_erase_select ON wellness.measures FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY measures_erase ON wellness.measures FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- The watermark of the newest fetch stored, which each write holds FOR UPDATE and moves on.
GRANT SELECT, INSERT ON wellness.fetches TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (fetched_at) ON wellness.fetches TO trainwise_api;
--> statement-breakpoint
CREATE POLICY fetches_select ON wellness.fetches FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY fetches_insert ON wellness.fetches FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY fetches_update ON wellness.fetches FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE wellness.fetches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON wellness.fetches TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY fetches_erase_select ON wellness.fetches FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY fetches_erase ON wellness.fetches FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
