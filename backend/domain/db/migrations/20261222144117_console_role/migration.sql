-- The support console's own login. backend/README.md, "The console, one Athlete at a time".
DO $$
BEGIN
  -- Made locally, with its password, by local-worker-login.sql before any migration.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_console') THEN
    CREATE ROLE trainwise_console LOGIN NOBYPASSRLS NOINHERIT;
  END IF;
END
$$;
--> statement-breakpoint
-- The Athlete the operator named for this transaction. It trusts that name, so no other role may call it.
CREATE FUNCTION athletes.console_athlete_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$
    SELECT nullif(current_setting('app.console_athlete_id', true), '')::uuid
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION athletes.console_athlete_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athletes.console_athlete_id() TO trainwise_console;
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes, planning, training, providers TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (id, user_id, synthetic, created_at) ON athletes.athletes TO trainwise_console;
--> statement-breakpoint
-- By User too, since an email names a User at Clerk; lookAt then names the Athlete it found.
CREATE POLICY athletes_console ON athletes.athletes FOR SELECT TO trainwise_console
  USING (
    id = (SELECT athletes.console_athlete_id())
    OR user_id = nullif(current_setting('app.console_user_id', true), '')
  );
--> statement-breakpoint
-- Single columns: a plan, an engine input, a Proposal's changes and reasons, a heart rate, a weight and an Activity's name can hold or show health data.
GRANT SELECT (athlete_id, time_zone, coach_agreed) ON athletes.athlete_profiles TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (id, athlete_id, name, date, sport, distance_meters, priority, created_at) ON planning.goal_events TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (id, athlete_id, based_on_id, engine_version, kept_until, drafted_at) ON planning.season_plan_versions TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (version_id, athlete_id, approved_at) ON planning.season_plan_approvals TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (version_id, athlete_id, declined_at) ON planning.season_plan_declines TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (id, athlete_id, drafted_against_id, engine_version, drafted_at) ON planning.proposals TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (proposal_id, athlete_id, answer, version_id, answered_at) ON planning.proposal_answers TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (id, athlete_id, sport, started_at, started_on, duration_seconds, distance_meters, training_load, provider, created_at) ON training.activities TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (activity_id, athlete_id, status, workout_id, workout_date, matched_at) ON training.activity_matches TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (athlete_id, provider, connected_at, lost_at) ON providers.connections TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (athlete_id, provider, connected_at, status, activities, advanced_at, finished_at) ON providers.imports TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (athlete_id, provider, key, date, status, failure, updated_at) ON providers.deliveries TO trainwise_console;
--> statement-breakpoint
CREATE POLICY athlete_profiles_console ON athletes.athlete_profiles FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY goal_events_console ON planning.goal_events FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_versions_console ON planning.season_plan_versions FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_approvals_console ON planning.season_plan_approvals FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY season_plan_declines_console ON planning.season_plan_declines FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY proposals_console ON planning.proposals FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY proposal_answers_console ON planning.proposal_answers FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY activities_console ON training.activities FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY activity_matches_console ON training.activity_matches FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY connections_console ON providers.connections FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY imports_console ON providers.imports FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
CREATE POLICY deliveries_console ON providers.deliveries FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
