-- A Version and an approval are only ever added, so a request may read and add them but never change or delete one.
GRANT SELECT, INSERT ON planning.season_plan_versions TO trainwise_api;
--> statement-breakpoint
GRANT SELECT, INSERT ON planning.season_plan_approvals TO trainwise_api;
--> statement-breakpoint
CREATE POLICY season_plan_versions_select ON planning.season_plan_versions FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_versions_insert ON planning.season_plan_versions FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_approvals_select ON planning.season_plan_approvals FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_approvals_insert ON planning.season_plan_approvals FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.season_plan_versions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE planning.season_plan_approvals FORCE ROW LEVEL SECURITY;
