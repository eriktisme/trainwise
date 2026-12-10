-- training/README.md, "Activity Questions": the API and the jobs Worker, acting as the Athlete, ask, withdraw and keep the answer; a question is never deleted, so no Activity is asked about twice.
GRANT SELECT, INSERT ON training.activity_questions TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (withdrawn_at, answer, pain_id, answered_at) ON training.activity_questions TO trainwise_api;
--> statement-breakpoint
CREATE POLICY activity_questions_select ON training.activity_questions FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_questions_insert ON training.activity_questions FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_questions_update ON training.activity_questions FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE training.activity_questions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON training.activity_questions TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY activity_questions_erase_select ON training.activity_questions FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_questions_erase ON training.activity_questions FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
