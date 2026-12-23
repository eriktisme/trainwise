-- sync/README.md, "Two phones". Read and written only as the Athlete; no query across athletes reads it.
GRANT SELECT, INSERT ON sync.latest_changes TO trainwise_api;
--> statement-breakpoint
-- A newer change takes a part over, never for another Athlete or part, and none is forgotten.
GRANT UPDATE (made_at, phone) ON sync.latest_changes TO trainwise_api;
--> statement-breakpoint
CREATE POLICY latest_changes_select ON sync.latest_changes FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY latest_changes_insert ON sync.latest_changes FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY latest_changes_update ON sync.latest_changes FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON sync.latest_changes TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY latest_changes_erase_select ON sync.latest_changes FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY latest_changes_erase ON sync.latest_changes FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE sync.latest_changes FORCE ROW LEVEL SECURITY;
