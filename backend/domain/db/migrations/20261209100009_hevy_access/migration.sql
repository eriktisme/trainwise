-- providers/README.md, "Sending strength sessions to Hevy". Read and written only as the Athlete; no query across athletes reads them.
GRANT SELECT, INSERT, UPDATE, DELETE ON providers.hevy_routines TO trainwise_api;
--> statement-breakpoint
CREATE POLICY hevy_routines_select ON providers.hevy_routines FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY hevy_routines_insert ON providers.hevy_routines FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY hevy_routines_update ON providers.hevy_routines FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY hevy_routines_delete ON providers.hevy_routines FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON providers.hevy_routines TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY hevy_routines_erase_select ON providers.hevy_routines FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY hevy_routines_erase ON providers.hevy_routines FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE providers.hevy_routines FORCE ROW LEVEL SECURITY;
