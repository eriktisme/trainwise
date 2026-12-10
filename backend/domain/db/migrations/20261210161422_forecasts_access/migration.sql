-- planning/README.md, "Forecasts": a job working as the Athlete keeps today's Forecast in place of an earlier one of the week, and deleting a Goal Event deletes its Forecasts, but never moves one to another Athlete, Goal Event or week.
GRANT SELECT, INSERT, DELETE ON planning.forecasts TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (day, engine_version, engine_input, season_plan_version_id, forecast, worked_out_at) ON planning.forecasts TO trainwise_api;
--> statement-breakpoint
CREATE POLICY forecasts_select ON planning.forecasts FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY forecasts_insert ON planning.forecasts FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY forecasts_update ON planning.forecasts FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY forecasts_delete ON planning.forecasts FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.forecasts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON planning.forecasts TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY forecasts_erase_select ON planning.forecasts FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY forecasts_erase ON planning.forecasts FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- The nightly and hourly runs ask for the Forecasts of every real Athlete with a Goal Event ahead, reading only whose it is and its date.
GRANT SELECT (athlete_id, date) ON planning.goal_events TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY goal_events_across ON planning.goal_events FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
