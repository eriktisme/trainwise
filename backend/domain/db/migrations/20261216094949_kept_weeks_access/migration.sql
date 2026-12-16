-- planning/README.md, "Kept Weeks": a job working as the Athlete judges each Week once, and the judgement is never changed or deleted but with the account.
GRANT SELECT, INSERT ON planning.kept_weeks TO trainwise_api;
--> statement-breakpoint
CREATE POLICY kept_weeks_select ON planning.kept_weeks FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY kept_weeks_insert ON planning.kept_weeks FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.kept_weeks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON planning.kept_weeks TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY kept_weeks_erase_select ON planning.kept_weeks FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY kept_weeks_erase ON planning.kept_weeks FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
