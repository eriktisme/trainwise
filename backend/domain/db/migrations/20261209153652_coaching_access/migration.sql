-- coaching/README.md: a request starts a turn or takes over one whose request died, then sets what it answered and spent; it never moves a turn to another Athlete or Conversation, or deletes one.
GRANT USAGE ON SCHEMA coaching TO trainwise_api;
--> statement-breakpoint
GRANT SELECT, INSERT ON coaching.turns TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (started_at, answer, outcome, messages, tool_calls, cost_micros) ON coaching.turns TO trainwise_api;
--> statement-breakpoint
CREATE POLICY turns_select ON coaching.turns FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY turns_insert ON coaching.turns FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY turns_update ON coaching.turns FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE coaching.turns FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT USAGE ON SCHEMA coaching TO trainwise_erasure;
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON coaching.turns TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY turns_erase_select ON coaching.turns FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY turns_erase ON coaching.turns FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
