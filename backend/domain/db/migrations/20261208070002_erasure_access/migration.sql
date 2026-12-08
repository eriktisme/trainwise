-- Erasing an account; domain/erasure/README.md says why only this role deletes everything, and only its Athlete's.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_erasure') THEN
    CREATE ROLE trainwise_erasure NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- Not inherited: eraseAthlete takes it for the erasing transaction alone, after asRealAthlete has named the User.
GRANT trainwise_erasure TO trainwise_jobs_worker WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes, planning, training, providers, sync, outbox TO trainwise_erasure;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.current_athlete_id() TO trainwise_erasure;
--> statement-breakpoint
-- A delete reads the column it is filtered by, so it needs that column and nothing else.
GRANT SELECT (id), DELETE ON athletes.athletes TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY athletes_erase_select ON athletes.athletes FOR SELECT TO trainwise_erasure
  USING (id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY athletes_erase ON athletes.athletes FOR DELETE TO trainwise_erasure
  USING (id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.interruptions TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY interruptions_erase_select ON athletes.interruptions FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY interruptions_erase ON athletes.interruptions FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.availabilities TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY availabilities_erase_select ON athletes.availabilities FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY availabilities_erase ON athletes.availabilities FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.sport_thresholds TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY sport_thresholds_erase_select ON athletes.sport_thresholds FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY sport_thresholds_erase ON athletes.sport_thresholds FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.athlete_profiles TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY athlete_profiles_erase_select ON athletes.athlete_profiles FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY athlete_profiles_erase ON athletes.athlete_profiles FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON planning.goal_events TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY goal_events_erase_select ON planning.goal_events FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY goal_events_erase ON planning.goal_events FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON planning.season_plan_approvals TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY season_plan_approvals_erase_select ON planning.season_plan_approvals FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_approvals_erase ON planning.season_plan_approvals FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON planning.season_plan_versions TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY season_plan_versions_erase_select ON planning.season_plan_versions FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_versions_erase ON planning.season_plan_versions FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON training.activities TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY activities_erase_select ON training.activities FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activities_erase ON training.activities FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON training.removed_activities TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY removed_activities_erase_select ON training.removed_activities FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY removed_activities_erase ON training.removed_activities FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON training.update_counters TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY update_counters_erase_select ON training.update_counters FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY update_counters_erase ON training.update_counters FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON providers.imports TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY imports_erase_select ON providers.imports FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY imports_erase ON providers.imports FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON providers.connections TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY connections_erase_select ON providers.connections FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY connections_erase ON providers.connections FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON sync.handled_commands TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY handled_commands_erase_select ON sync.handled_commands FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY handled_commands_erase ON sync.handled_commands FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT (id, athlete_id), DELETE ON outbox.messages TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY messages_erase_select ON outbox.messages FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY messages_erase ON outbox.messages FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- A handled record carries only its message's ID, so it is the erased Athlete's through that message.
GRANT SELECT (message_id), DELETE ON outbox.handled_messages TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY handled_messages_erase_select ON outbox.handled_messages FOR SELECT TO trainwise_erasure
  USING (message_id IN (SELECT id FROM outbox.messages WHERE athlete_id = (SELECT athletes.current_athlete_id())));
--> statement-breakpoint
CREATE POLICY handled_messages_erase ON outbox.handled_messages FOR DELETE TO trainwise_erasure
  USING (message_id IN (SELECT id FROM outbox.messages WHERE athlete_id = (SELECT athletes.current_athlete_id())));
