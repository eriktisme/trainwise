-- Planning gives a Missed Workout it answers without a Proposal its reasons, and changes nothing else of it.
GRANT UPDATE (reasons) ON training.missed_workouts TO trainwise_api;
--> statement-breakpoint
CREATE POLICY missed_workouts_update ON training.missed_workouts FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
