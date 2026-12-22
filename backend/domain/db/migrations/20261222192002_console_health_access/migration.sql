-- The console's health data gate. backend/domain/console/README.md, "The health data gate".
DO $$
BEGIN
  -- Made locally, with its password, by local-worker-login.sql before any migration.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainwise_console_health') THEN
    CREATE ROLE trainwise_console_health LOGIN NOBYPASSRLS NOINHERIT;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA console TO trainwise_console_health;
--> statement-breakpoint
-- When health data opened by a line of this time closes; the one place the 15 minutes are written.
CREATE FUNCTION console.health_closes_at(opened_at timestamptz) RETURNS timestamptz
  LANGUAGE sql STABLE
  AS $$
    SELECT opened_at + interval '15 minutes'
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION console.health_closes_at(timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION console.health_closes_at(timestamptz) TO trainwise_console_health;
--> statement-breakpoint
GRANT SELECT (id, athlete_id, operator, at, action, reason, ticket_number) ON console.audit_lines TO trainwise_console_health;
--> statement-breakpoint
-- An opening is its own audit line, which only trainwise_console adds and no one changes, so this role sees only this operator's openings still in time, and their closings.
-- clock_timestamp(), since now() stands still for as long as a transaction is held open. A closing has no end time, or an opening could outlive it.
CREATE POLICY audit_lines_health_select ON console.audit_lines FOR SELECT TO trainwise_console_health
  USING (
    athlete_id = nullif(current_setting('app.console_athlete_id', true), '')::uuid
    AND operator = nullif(current_setting('app.console_operator', true), '')
    AND (
      action = 'closed_health_data'
      OR (action = 'opened_health_data' AND clock_timestamp() < console.health_closes_at(at))
    )
  );
--> statement-breakpoint
-- The newest opening the policy above shows its caller that no closing came after, or null, so it is never SECURITY DEFINER.
-- By number and not by time, since two lines can share a time and a line's time is when its transaction began.
CREATE FUNCTION console.open_health_line_id() RETURNS bigint
  LANGUAGE sql STABLE
  AS $$
    SELECT max(opening.id)
    FROM console.audit_lines opening
    WHERE opening.action = 'opened_health_data'
      AND NOT EXISTS (
        SELECT FROM console.audit_lines closing
        WHERE closing.action = 'closed_health_data'
          AND closing.athlete_id = opening.athlete_id
          AND closing.operator = opening.operator
          AND closing.id > opening.id
      )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION console.open_health_line_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION console.open_health_line_id() TO trainwise_console_health;
--> statement-breakpoint
-- The Athlete the named operator has open now, or null.
CREATE FUNCTION console.open_health_athlete_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$
    SELECT athlete_id FROM console.audit_lines WHERE id = console.open_health_line_id()
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION console.open_health_athlete_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION console.open_health_athlete_id() TO trainwise_console_health;
--> statement-breakpoint
-- It says that it read or closed, and never that it opened, so this login cannot open anything for itself.
GRANT INSERT (operator, athlete_id, action, reason, ticket_number) ON console.audit_lines TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY audit_lines_health_insert ON console.audit_lines FOR INSERT TO trainwise_console_health
  WITH CHECK (
    action IN ('read_health_data', 'closed_health_data')
    AND athlete_id = (SELECT console.open_health_athlete_id())
    AND operator = nullif(current_setting('app.console_operator', true), '')
  );
--> statement-breakpoint
-- Those two are the other login's to write, for the one operator it was given.
ALTER POLICY audit_lines_console_insert ON console.audit_lines
  WITH CHECK (
    (athlete_id IS NULL OR athlete_id = (SELECT athletes.console_athlete_id()))
    AND action NOT IN ('read_health_data', 'closed_health_data')
  );
--> statement-breakpoint
GRANT USAGE ON SCHEMA athletes TO trainwise_console_health;
--> statement-breakpoint
GRANT SELECT (id, user_id) ON athletes.athletes TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY athletes_health ON athletes.athletes FOR SELECT TO trainwise_console_health
  USING (id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id, time_zone) ON athletes.athlete_profiles TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY athlete_profiles_health ON athletes.athlete_profiles FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id, type, starts_on, ends_on, restriction) ON athletes.interruptions TO trainwise_console_health;
--> statement-breakpoint
-- The list mirrors MEDICAL_TYPES in contexts/athletes/domain/interruption.ts; a holiday is not health data.
CREATE POLICY interruptions_health ON athletes.interruptions FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()) AND type IN ('illness', 'injury', 'surgery'));
--> statement-breakpoint
GRANT USAGE ON SCHEMA wellness TO trainwise_console_health;
--> statement-breakpoint
-- Never the input, nor what was measured.
GRANT SELECT (athlete_id, day, readiness) ON wellness.readiness TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY readiness_health ON wellness.readiness FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id, day, questions, answers) ON wellness.check_ins TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY check_ins_health ON wellness.check_ins FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT USAGE ON SCHEMA planning TO trainwise_console_health;
--> statement-breakpoint
-- The plan holds the Week's planned Training Load and the trade-offs, which the backend takes out of it; never the engine's input.
GRANT SELECT (id, athlete_id, plan, drafted_at) ON planning.season_plan_versions TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY season_plan_versions_health ON planning.season_plan_versions FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT SELECT (version_id, athlete_id, approved_at) ON planning.season_plan_approvals TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY season_plan_approvals_health ON planning.season_plan_approvals FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT SELECT (id, athlete_id, reasons, drafted_at) ON planning.proposals TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY proposals_health ON planning.proposals FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT USAGE ON SCHEMA training TO trainwise_console_health;
--> statement-breakpoint
-- The Training Load done, which the share done needs.
GRANT SELECT (id, athlete_id, started_at, started_on, training_load) ON training.activities TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY activities_health ON training.activities FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
--> statement-breakpoint
GRANT SELECT (activity_id, athlete_id, status) ON training.activity_matches TO trainwise_console_health;
--> statement-breakpoint
CREATE POLICY activity_matches_health ON training.activity_matches FOR SELECT TO trainwise_console_health
  USING (athlete_id = (SELECT console.open_health_athlete_id()));
