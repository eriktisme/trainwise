-- coaching/README.md, "Insights": an Update raises an Insight, passes it, reopens it within its grace or points it at a newer suggestion; it never moves one to another Athlete, changes what was noticed, or deletes one.
GRANT SELECT, INSERT ON coaching.insights TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (passed_on, suggests_kind, suggests_id) ON coaching.insights TO trainwise_api;
--> statement-breakpoint
CREATE POLICY insights_select ON coaching.insights FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY insights_insert ON coaching.insights FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY insights_update ON coaching.insights FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE coaching.insights FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON coaching.insights TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY insights_erase_select ON coaching.insights FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY insights_erase ON coaching.insights FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
