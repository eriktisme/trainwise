-- planning/README.md, "Changing a strength Workout by hand". Read and written only as the Athlete; no query across athletes reads it.
GRANT SELECT, INSERT, DELETE ON planning.exercise_changes TO trainwise_api;
--> statement-breakpoint
-- A change is replaced in place, never moved to another Athlete or Workout.
GRANT UPDATE (date, base, edits, changed, training_load, changed_at) ON planning.exercise_changes TO trainwise_api;
--> statement-breakpoint
CREATE POLICY exercise_changes_select ON planning.exercise_changes FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_changes_insert ON planning.exercise_changes FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_changes_update ON planning.exercise_changes FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_changes_delete ON planning.exercise_changes FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON planning.exercise_changes TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY exercise_changes_erase_select ON planning.exercise_changes FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_changes_erase ON planning.exercise_changes FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.exercise_changes FORCE ROW LEVEL SECURITY;
