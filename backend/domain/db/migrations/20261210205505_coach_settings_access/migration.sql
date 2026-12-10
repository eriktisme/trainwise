-- athletes/README.md, "Coach Settings": the API sets its own Athlete's, and jobs read them as that Athlete through asRealAthlete, so nothing goes to trainwise_jobs.
GRANT SELECT, INSERT ON athletes.coach_settings TO trainwise_api;
--> statement-breakpoint
-- UPDATE leaves out the ID, so no row can move to another Athlete.
GRANT UPDATE (notify_proposals, notify_questions, daily_reminder, reminder_at, quiet_hours, quiet_from, quiet_until, look_at_activities, prepare_proposals, proposals_off_at) ON athletes.coach_settings TO trainwise_api;
--> statement-breakpoint
CREATE POLICY coach_settings_select ON athletes.coach_settings FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY coach_settings_insert ON athletes.coach_settings FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY coach_settings_update ON athletes.coach_settings FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.coach_settings TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY coach_settings_erase_select ON athletes.coach_settings FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY coach_settings_erase ON athletes.coach_settings FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE athletes.coach_settings FORCE ROW LEVEL SECURITY;
