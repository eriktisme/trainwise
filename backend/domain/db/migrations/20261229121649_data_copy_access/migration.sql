-- domain/data-copy/README.md: an Athlete's Data Copy holds the history of their account, read as they are.
GRANT SELECT ON athletes.account_history TO trainwise_api;
--> statement-breakpoint
CREATE POLICY account_history_select ON athletes.account_history FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
