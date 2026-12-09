-- planning/README.md, "Pain": a Pain Report is only ever added, so a request may read and add one but never change or delete it.
GRANT SELECT, INSERT ON planning.pain_reports TO trainwise_api;
--> statement-breakpoint
CREATE POLICY pain_reports_select ON planning.pain_reports FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY pain_reports_insert ON planning.pain_reports FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.pain_reports FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON planning.pain_reports TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY pain_reports_erase_select ON planning.pain_reports FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY pain_reports_erase ON planning.pain_reports FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
