-- coaching/README.md, "Pinning, archiving and deleting": the Athlete pins, archives and deletes their own Conversations; a row never moves to another Athlete or another Conversation, and is never deleted but with the account.
GRANT SELECT, INSERT ON coaching.conversations TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (pinned_at, archived_at, deleted_at) ON coaching.conversations TO trainwise_api;
--> statement-breakpoint
CREATE POLICY conversations_select ON coaching.conversations FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY conversations_insert ON coaching.conversations FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY conversations_update ON coaching.conversations FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE coaching.conversations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Deleting a Conversation erases its messages, only the Athlete's own.
GRANT DELETE ON coaching.turns TO trainwise_api;
--> statement-breakpoint
CREATE POLICY turns_delete ON coaching.turns FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON coaching.conversations TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY conversations_erase_select ON coaching.conversations FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY conversations_erase ON coaching.conversations FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
