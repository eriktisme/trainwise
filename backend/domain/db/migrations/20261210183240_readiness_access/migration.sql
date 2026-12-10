-- wellness/README.md: the Athlete's request or a job acting for them works out the day's Readiness again and replaces it; it never moves one to another Athlete or day.
GRANT SELECT, INSERT ON wellness.readiness TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (engine_version, engine_input, engine_input_hash, readiness, worked_out_at) ON wellness.readiness TO trainwise_api;
--> statement-breakpoint
CREATE POLICY readiness_select ON wellness.readiness FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY readiness_insert ON wellness.readiness FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY readiness_update ON wellness.readiness FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE wellness.readiness FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON wellness.readiness TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY readiness_erase_select ON wellness.readiness FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY readiness_erase ON wellness.readiness FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
