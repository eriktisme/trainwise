-- A Proposal and its answer are only ever added, so a request may read and add them but never change or delete one.
GRANT SELECT, INSERT ON planning.proposals TO trainwise_api;
--> statement-breakpoint
GRANT SELECT, INSERT ON planning.proposal_answers TO trainwise_api;
--> statement-breakpoint
CREATE POLICY proposals_select ON planning.proposals FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY proposals_insert ON planning.proposals FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY proposal_answers_select ON planning.proposal_answers FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY proposal_answers_insert ON planning.proposal_answers FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.proposals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE planning.proposal_answers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account deletes both, answers first, since an answer names its Proposal.
GRANT SELECT (athlete_id), DELETE ON planning.proposal_answers TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY proposal_answers_erase_select ON planning.proposal_answers FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY proposal_answers_erase ON planning.proposal_answers FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON planning.proposals TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY proposals_erase_select ON planning.proposals FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY proposals_erase ON planning.proposals FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
