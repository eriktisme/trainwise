-- The waitlist's season log list belongs to no Athlete, so it has a role of its own, which the API's login takes only for that transaction.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_season_log') THEN
    CREATE ROLE trainwise_season_log NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- Not inherited, so a request for an Athlete never holds it.
GRANT trainwise_season_log TO trainwise_worker WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
GRANT USAGE ON SCHEMA season_log TO trainwise_season_log;
--> statement-breakpoint
-- Adds an address and removes one, reading no more than the address a delete is filtered by, never when it was confirmed.
GRANT INSERT (email), SELECT (email), DELETE ON season_log.subscribers TO trainwise_season_log;
--> statement-breakpoint
CREATE POLICY subscribers_insert ON season_log.subscribers FOR INSERT TO trainwise_season_log
  WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY subscribers_select ON season_log.subscribers FOR SELECT TO trainwise_season_log
  USING (true);
--> statement-breakpoint
CREATE POLICY subscribers_delete ON season_log.subscribers FOR DELETE TO trainwise_season_log
  USING (true);
--> statement-breakpoint
ALTER TABLE season_log.subscribers FORCE ROW LEVEL SECURITY;
