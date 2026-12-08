-- training/README.md, "Matching": the API and the jobs Worker, acting as the Athlete, match, answer and remove.
GRANT SELECT, INSERT, UPDATE, DELETE ON training.activity_matches TO trainwise_api;
--> statement-breakpoint
CREATE POLICY activity_matches_select ON training.activity_matches FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_matches_insert ON training.activity_matches FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_matches_update ON training.activity_matches FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_matches_delete ON training.activity_matches FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE training.activity_matches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- A Missed Workout is marked, and cleared once an Activity turns up for it; never changed.
GRANT SELECT, INSERT, DELETE ON training.missed_workouts TO trainwise_api;
--> statement-breakpoint
CREATE POLICY missed_workouts_select ON training.missed_workouts FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY missed_workouts_insert ON training.missed_workouts FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY missed_workouts_delete ON training.missed_workouts FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE training.missed_workouts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON training.activity_matches TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY activity_matches_erase_select ON training.activity_matches FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_matches_erase ON training.activity_matches FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON training.missed_workouts TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY missed_workouts_erase_select ON training.missed_workouts FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY missed_workouts_erase ON training.missed_workouts FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- The nightly run asks for matching for every real Athlete with an approved plan; it reads which, and nothing of the plan.
GRANT USAGE ON SCHEMA planning TO trainwise_jobs;
--> statement-breakpoint
GRANT SELECT (athlete_id) ON planning.season_plan_approvals TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY season_plan_approvals_across ON planning.season_plan_approvals FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
