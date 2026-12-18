-- coaching/README.md, "When the Coach acts on its own": the jobs Worker, acting for the Athlete, records each Message Batch it sends and deletes the record once Anthropic has deleted the batch; a row is never changed.
GRANT SELECT, INSERT, DELETE ON coaching.batches TO trainwise_api;
--> statement-breakpoint
CREATE POLICY batches_select ON coaching.batches FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY batches_insert ON coaching.batches FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY batches_delete ON coaching.batches FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE coaching.batches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON coaching.batches TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY batches_erase_select ON coaching.batches FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY batches_erase ON coaching.batches FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
