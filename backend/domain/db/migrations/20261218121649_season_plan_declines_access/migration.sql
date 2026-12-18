-- A decline is only ever added, so a request may read and add one but never change or delete it.
GRANT SELECT, INSERT ON planning.season_plan_declines TO trainwise_api;
--> statement-breakpoint
CREATE POLICY season_plan_declines_select ON planning.season_plan_declines FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_declines_insert ON planning.season_plan_declines FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.season_plan_declines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON planning.season_plan_declines TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY season_plan_declines_erase_select ON planning.season_plan_declines FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_declines_erase ON planning.season_plan_declines FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
