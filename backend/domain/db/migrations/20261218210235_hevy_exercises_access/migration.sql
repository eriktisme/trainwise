-- providers/README.md, "The Athlete's Exercise List". Read and written only as the Athlete; no query across athletes reads it.
GRANT SELECT, INSERT, DELETE ON providers.hevy_exercises TO trainwise_api;
--> statement-breakpoint
CREATE POLICY hevy_exercises_select ON providers.hevy_exercises FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY hevy_exercises_insert ON providers.hevy_exercises FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY hevy_exercises_delete ON providers.hevy_exercises FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON providers.hevy_exercises TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY hevy_exercises_erase_select ON providers.hevy_exercises FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY hevy_exercises_erase ON providers.hevy_exercises FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE providers.hevy_exercises FORCE ROW LEVEL SECURITY;
