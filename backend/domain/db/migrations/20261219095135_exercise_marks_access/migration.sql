-- planning/README.md, "Liking and avoiding exercises". Read and written only as the Athlete; no query across athletes reads it.
GRANT SELECT, INSERT, DELETE ON planning.exercise_marks TO trainwise_api;
--> statement-breakpoint
-- A mark is replaced in place, or put to use or kept unused as Hevy connects and disconnects, never moved to another Athlete or exercise.
GRANT UPDATE (mark, title, type, primary_muscle_group, equipment, marked_at, in_use) ON planning.exercise_marks TO trainwise_api;
--> statement-breakpoint
CREATE POLICY exercise_marks_select ON planning.exercise_marks FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_marks_insert ON planning.exercise_marks FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_marks_update ON planning.exercise_marks FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_marks_delete ON planning.exercise_marks FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON planning.exercise_marks TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY exercise_marks_erase_select ON planning.exercise_marks FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY exercise_marks_erase ON planning.exercise_marks FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.exercise_marks FORCE ROW LEVEL SECURITY;
