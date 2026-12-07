GRANT USAGE ON SCHEMA providers TO trainwise_api;
--> statement-breakpoint
-- UPDATE, since connecting again replaces the token Intervals.icu just replaced on its side.
GRANT SELECT, INSERT, UPDATE, DELETE ON providers.connections TO trainwise_api;
--> statement-breakpoint
CREATE POLICY connections_select ON providers.connections FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY connections_insert ON providers.connections FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY connections_update ON providers.connections FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY connections_delete ON providers.connections FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Nothing for trainwise_jobs: a job that needs a token acts for one Athlete. providers/README.md, "Background jobs".
ALTER TABLE providers.connections FORCE ROW LEVEL SECURITY;
