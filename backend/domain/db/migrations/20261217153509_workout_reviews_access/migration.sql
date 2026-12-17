-- coaching/README.md, "Workout Reviews": the Athlete reads or dismisses a Workout Review on every phone, each set once; a row never moves to another Athlete or Activity, and is never deleted but with the account.
GRANT SELECT, INSERT ON coaching.workout_reviews TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (read_at, dismissed_at) ON coaching.workout_reviews TO trainwise_api;
--> statement-breakpoint
CREATE POLICY workout_reviews_select ON coaching.workout_reviews FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY workout_reviews_insert ON coaching.workout_reviews FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY workout_reviews_update ON coaching.workout_reviews FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE coaching.workout_reviews FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON coaching.workout_reviews TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY workout_reviews_erase_select ON coaching.workout_reviews FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY workout_reviews_erase ON coaching.workout_reviews FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
