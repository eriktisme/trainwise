-- What the checks on an Athlete's page in the console read. backend/README.md, "The console, one Athlete at a time".
-- Whether the Athlete turned the Coach on, and no other answer or measure of their profile.
GRANT SELECT (athlete_id, coach_agreed, coach_wording) ON athletes.athlete_profiles TO trainwise_console;
--> statement-breakpoint
CREATE POLICY athlete_profiles_console ON athletes.athlete_profiles FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT USAGE ON SCHEMA coaching TO trainwise_console;
--> statement-breakpoint
-- What each turn cost and when, never a word of it.
GRANT SELECT (athlete_id, asked_at, cost_micros, held_micros) ON coaching.turns TO trainwise_console;
--> statement-breakpoint
CREATE POLICY turns_console ON coaching.turns FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT USAGE ON SCHEMA providers TO trainwise_console;
--> statement-breakpoint
-- Never a token, sealed or not, nor the account at the Provider.
GRANT SELECT (athlete_id, provider, connected_at, lost_at) ON providers.connections TO trainwise_console;
--> statement-breakpoint
CREATE POLICY connections_console ON providers.connections FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT SELECT (athlete_id, provider, status) ON providers.imports TO trainwise_console;
--> statement-breakpoint
CREATE POLICY imports_console ON providers.imports FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
-- Never what was sent.
GRANT SELECT (athlete_id, provider, date, status, failure, updated_at) ON providers.deliveries TO trainwise_console;
--> statement-breakpoint
CREATE POLICY deliveries_console ON providers.deliveries FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT USAGE ON SCHEMA planning TO trainwise_console;
--> statement-breakpoint
-- Never the plan or the engine's input, which holds Interruptions and Restrictions.
GRANT SELECT (id, athlete_id, drafted_at) ON planning.season_plan_versions TO trainwise_console;
--> statement-breakpoint
CREATE POLICY season_plan_versions_console ON planning.season_plan_versions FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT SELECT (version_id, athlete_id, approved_at) ON planning.season_plan_approvals TO trainwise_console;
--> statement-breakpoint
CREATE POLICY season_plan_approvals_console ON planning.season_plan_approvals FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT SELECT (version_id, athlete_id) ON planning.season_plan_declines TO trainwise_console;
--> statement-breakpoint
CREATE POLICY season_plan_declines_console ON planning.season_plan_declines FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
