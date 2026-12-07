-- Row-level security for the training schema, as backend/README.md's pattern
-- shows: the API sees and adds only the signed-in Athlete's Activities.
GRANT USAGE ON SCHEMA training TO trainwise_api;
--> statement-breakpoint
-- Only what the code does: an Activity is recorded and read, never changed.
GRANT SELECT, INSERT ON training.activities TO trainwise_api;
--> statement-breakpoint
CREATE POLICY activities_select ON training.activities FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activities_insert ON training.activities FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Across athletes, every real Athlete's Activities and no Synthetic Athlete's.
GRANT USAGE ON SCHEMA training TO trainwise_jobs;
--> statement-breakpoint
GRANT SELECT ON training.activities TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY activities_across ON training.activities FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
--> statement-breakpoint
ALTER TABLE training.activities FORCE ROW LEVEL SECURITY;
