GRANT USAGE ON SCHEMA planning TO trainwise_api;
--> statement-breakpoint
-- A removed Goal Event is marked, never deleted, and its ID, Athlete and creation never change.
GRANT SELECT, INSERT ON planning.goal_events TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (name, date, sport, distance_meters, priority, minimum_target_seconds, stretch_target_seconds, removed_at) ON planning.goal_events TO trainwise_api;
--> statement-breakpoint
CREATE POLICY goal_events_select ON planning.goal_events FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY goal_events_insert ON planning.goal_events FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY goal_events_update ON planning.goal_events FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.goal_events FORCE ROW LEVEL SECURITY;
