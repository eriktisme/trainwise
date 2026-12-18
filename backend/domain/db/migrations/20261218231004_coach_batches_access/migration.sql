-- coaching/README.md, "When the Coach acts on its own": the jobs Worker, acting for the Athlete, records each Message Batch before it sends it, again from a new time when no batch came of it, adds Anthropic's ID once it has one, and deletes the record once Anthropic has deleted the batch.
GRANT SELECT, INSERT, DELETE ON coaching.batches TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (id, sent_at) ON coaching.batches TO trainwise_api;
--> statement-breakpoint
CREATE POLICY batches_select ON coaching.batches FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY batches_insert ON coaching.batches FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY batches_update ON coaching.batches FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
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
--> statement-breakpoint
-- coaching/README.md, "Sent once": the jobs Worker, acting for the Athlete, records a send whose answer was lost by its custom ID alone, so erasing an account keeps it; the hourly sweep reads it across Athletes and forgets it as trainwise_erasure, as forgetting erased Users does.
GRANT INSERT ON coaching.lost_sends TO trainwise_api;
--> statement-breakpoint
CREATE POLICY lost_sends_insert ON coaching.lost_sends FOR INSERT TO trainwise_api
  WITH CHECK (true);
--> statement-breakpoint
GRANT USAGE ON SCHEMA coaching TO trainwise_jobs;
--> statement-breakpoint
GRANT SELECT ON coaching.lost_sends TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY lost_sends_sweep ON coaching.lost_sends FOR SELECT TO trainwise_jobs
  USING (true);
--> statement-breakpoint
GRANT SELECT (custom_id), DELETE ON coaching.lost_sends TO trainwise_erasure;
--> statement-breakpoint
-- Only once a send could no longer make a batch: a minute's timeout and a minute for clocks; holding no Athlete's data, it is no one Athlete's.
CREATE POLICY lost_sends_forget_select ON coaching.lost_sends FOR SELECT TO trainwise_erasure
  USING (sent_at < now() - interval '2 minutes');
--> statement-breakpoint
CREATE POLICY lost_sends_forget ON coaching.lost_sends FOR DELETE TO trainwise_erasure
  USING (sent_at < now() - interval '2 minutes');
--> statement-breakpoint
ALTER TABLE coaching.lost_sends FORCE ROW LEVEL SECURITY;
