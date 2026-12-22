-- What the Season Plan tab in the console reads. backend/README.md, "What the console may never read".
-- The zone the Athlete's Week runs in, and no other part of their profile.
GRANT SELECT (time_zone) ON athletes.athlete_profiles TO trainwise_console;
--> statement-breakpoint
-- Which Version it was drafted on and by which engine, never the plan or the engine's input.
GRANT SELECT (based_on_id, engine_version) ON planning.season_plan_versions TO trainwise_console;
--> statement-breakpoint
GRANT SELECT (declined_at) ON planning.season_plan_declines TO trainwise_console;
--> statement-breakpoint
-- Never its changes, its reasons or the engine's input, each of which can come from an illness or a Pain Report.
GRANT SELECT (id, athlete_id, drafted_against_id, drafted_at) ON planning.proposals TO trainwise_console;
--> statement-breakpoint
CREATE POLICY proposals_console ON planning.proposals FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT SELECT (proposal_id, athlete_id, answer, version_id, answered_at) ON planning.proposal_answers TO trainwise_console;
--> statement-breakpoint
CREATE POLICY proposal_answers_console ON planning.proposal_answers FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
-- Never its name, which is the Athlete's own words.
GRANT SELECT (id, athlete_id, date, sport, distance_meters, priority, removed_at) ON planning.goal_events TO trainwise_console;
--> statement-breakpoint
CREATE POLICY goal_events_console ON planning.goal_events FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
-- The Week's Training Load is summed from this; the Activities and Delivery tab's migration opened the rest of the row it needs.
GRANT SELECT (training_load) ON training.activities TO trainwise_console;
