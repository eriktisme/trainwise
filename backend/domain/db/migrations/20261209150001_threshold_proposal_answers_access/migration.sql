-- planning/README.md, "Threshold Proposals": an answer is only ever added, so a request may read and add one but never change or delete it.
GRANT SELECT, INSERT ON planning.threshold_proposal_answers TO trainwise_api;
--> statement-breakpoint
CREATE POLICY threshold_proposal_answers_select ON planning.threshold_proposal_answers FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY threshold_proposal_answers_insert ON planning.threshold_proposal_answers FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE planning.threshold_proposal_answers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON planning.threshold_proposal_answers TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY threshold_proposal_answers_erase_select ON planning.threshold_proposal_answers FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY threshold_proposal_answers_erase ON planning.threshold_proposal_answers FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
