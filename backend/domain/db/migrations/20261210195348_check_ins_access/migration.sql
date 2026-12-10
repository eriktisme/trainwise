-- wellness/README.md: the Athlete's request, or a job acting for them, decides the day's Check-in once and keeps their answers; it never moves one to another Athlete or day, nor changes what was asked.
GRANT SELECT, INSERT ON wellness.check_ins TO trainwise_api;
--> statement-breakpoint
GRANT UPDATE (answers, pain_id, answered_at) ON wellness.check_ins TO trainwise_api;
--> statement-breakpoint
CREATE POLICY check_ins_select ON wellness.check_ins FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY check_ins_insert ON wellness.check_ins FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY check_ins_update ON wellness.check_ins FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE wellness.check_ins FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON wellness.check_ins TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY check_ins_erase_select ON wellness.check_ins FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY check_ins_erase ON wellness.check_ins FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
