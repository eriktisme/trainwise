GRANT USAGE ON SCHEMA sync TO trainwise_api;
--> statement-breakpoint
-- A request claims a Command, reads how it was answered before, and sets its answer; it never forgets one.
GRANT SELECT, INSERT ON sync.handled_commands TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (outcome, reason, message) ON sync.handled_commands TO trainwise_api;
--> statement-breakpoint
CREATE POLICY handled_commands_select ON sync.handled_commands FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY handled_commands_insert ON sync.handled_commands FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY handled_commands_update ON sync.handled_commands FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE sync.handled_commands FORCE ROW LEVEL SECURITY;
