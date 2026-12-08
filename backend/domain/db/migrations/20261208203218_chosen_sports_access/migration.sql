-- athletes/README.md, "Chosen Sports": the API sets its own Athlete's; nothing to trainwise_jobs, which no query across athletes needs.
GRANT SELECT, INSERT ON athletes.chosen_sports TO trainwise_api;
--> statement-breakpoint
-- UPDATE leaves out the ID, so no row can move to another Athlete.
GRANT UPDATE (sports) ON athletes.chosen_sports TO trainwise_api;
--> statement-breakpoint
CREATE POLICY chosen_sports_select ON athletes.chosen_sports FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY chosen_sports_insert ON athletes.chosen_sports FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY chosen_sports_update ON athletes.chosen_sports FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.chosen_sports TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY chosen_sports_erase_select ON athletes.chosen_sports FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY chosen_sports_erase ON athletes.chosen_sports FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE athletes.chosen_sports FORCE ROW LEVEL SECURITY;
