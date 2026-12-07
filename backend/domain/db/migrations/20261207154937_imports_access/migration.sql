-- backend/README.md, "The jobs Worker's login and roles", and providers/README.md, "Importing history".
GRANT SELECT, INSERT, UPDATE, DELETE ON providers.imports TO trainwise_api;
--> statement-breakpoint
CREATE POLICY imports_select ON providers.imports FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY imports_insert ON providers.imports FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY imports_update ON providers.imports FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY imports_delete ON providers.imports FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Only what the hourly sweep needs to find a stalled Import; it fails each one as its Athlete. Never the connections.
GRANT USAGE ON SCHEMA providers TO trainwise_jobs;
--> statement-breakpoint
GRANT SELECT (athlete_id, status, advanced_at) ON providers.imports TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY imports_across ON providers.imports FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
--> statement-breakpoint
ALTER TABLE providers.imports FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Acts for one Athlete at a time as the API would, and finds their User as trainwise_jobs, which hides Synthetic Athletes.
GRANT trainwise_api TO trainwise_jobs_worker WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
GRANT trainwise_jobs TO trainwise_jobs_worker WITH INHERIT FALSE, SET TRUE;
