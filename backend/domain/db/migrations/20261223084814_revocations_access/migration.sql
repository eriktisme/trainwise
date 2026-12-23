-- providers/README.md, "Erasing an account": only the job that revokes a kept token may read it, so it has a role of its own.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_revoker') THEN
    CREATE ROLE trainwise_revoker NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- Not inherited, so a job holds it only for the transaction that takes it.
GRANT trainwise_revoker TO trainwise_jobs_worker WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
GRANT USAGE ON SCHEMA providers TO trainwise_revoker;
--> statement-breakpoint
-- The erasing transaction adds one, only while it still acts for the Athlete, and reads none.
GRANT INSERT (id, sealed) ON providers.revocations TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY revocations_insert ON providers.revocations FOR INSERT TO trainwise_erasure
  WITH CHECK ((SELECT athletes.current_athlete_id()) IS NOT NULL);
--> statement-breakpoint
-- Belonging to no Athlete any more, they are scoped by the role alone.
GRANT SELECT, UPDATE (passes), DELETE ON providers.revocations TO trainwise_revoker;
--> statement-breakpoint
CREATE POLICY revocations_select ON providers.revocations FOR SELECT TO trainwise_revoker
  USING (true);
--> statement-breakpoint
CREATE POLICY revocations_update ON providers.revocations FOR UPDATE TO trainwise_revoker
  USING (true);
--> statement-breakpoint
CREATE POLICY revocations_delete ON providers.revocations FOR DELETE TO trainwise_revoker
  USING (true);
--> statement-breakpoint
ALTER TABLE providers.revocations FORCE ROW LEVEL SECURITY;
