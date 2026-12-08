-- providers/README.md, "Sending Workouts to the watch". Read and written only as the Athlete; no query across athletes reads them.
GRANT SELECT, INSERT, UPDATE, DELETE ON providers.deliveries TO trainwise_api;
--> statement-breakpoint
CREATE POLICY deliveries_select ON providers.deliveries FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY deliveries_insert ON providers.deliveries FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY deliveries_update ON providers.deliveries FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY deliveries_delete ON providers.deliveries FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON providers.deliveries TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY deliveries_erase_select ON providers.deliveries FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY deliveries_erase ON providers.deliveries FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE providers.deliveries FORCE ROW LEVEL SECURITY;
