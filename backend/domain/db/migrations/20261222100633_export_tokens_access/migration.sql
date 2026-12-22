-- athletes/README.md, "Export Tokens": the API makes, renews, deletes and checks its own Athlete's, so nothing goes to trainwise_jobs.
GRANT SELECT, INSERT, DELETE ON athletes.export_tokens TO trainwise_api;
--> statement-breakpoint
-- Renewing moves only when it runs out, and an Export notes when it was last used, so no row can move to another Athlete or take another token.
GRANT UPDATE (expires_at, last_used_at) ON athletes.export_tokens TO trainwise_api;
--> statement-breakpoint
CREATE POLICY export_tokens_select ON athletes.export_tokens FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY export_tokens_insert ON athletes.export_tokens FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY export_tokens_update ON athletes.export_tokens FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY export_tokens_delete ON athletes.export_tokens FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.export_tokens TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY export_tokens_erase_select ON athletes.export_tokens FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY export_tokens_erase ON athletes.export_tokens FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE athletes.export_tokens FORCE ROW LEVEL SECURITY;
