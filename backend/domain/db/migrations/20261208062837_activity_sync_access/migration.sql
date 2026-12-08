-- training/README.md, "Updates": a webhook or the nightly Sync changes and removes an Activity, and the Update follows commit order.
GRANT UPDATE, DELETE ON training.activities TO trainwise_api;
--> statement-breakpoint
CREATE POLICY activities_update ON training.activities FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY activities_delete ON training.activities FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON training.removed_activities TO trainwise_api;
--> statement-breakpoint
CREATE POLICY removed_activities_select ON training.removed_activities FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY removed_activities_insert ON training.removed_activities FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY removed_activities_update ON training.removed_activities FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE training.removed_activities FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON training.update_counters TO trainwise_api;
--> statement-breakpoint
CREATE POLICY update_counters_select ON training.update_counters FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY update_counters_insert ON training.update_counters FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY update_counters_update ON training.update_counters FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE training.update_counters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Every Activity stored so far keeps the order it had, by when it was stored.
UPDATE training.activities AS a SET stored_seq = numbered.seq
  FROM (
    SELECT id, row_number() OVER (PARTITION BY athlete_id ORDER BY created_at, id) AS seq
    FROM training.activities
  ) AS numbered
  WHERE a.id = numbered.id;
--> statement-breakpoint
INSERT INTO training.update_counters (athlete_id, last)
  SELECT athlete_id, max(stored_seq) FROM training.activities GROUP BY athlete_id;
--> statement-breakpoint
-- A webhook names an Intervals.icu Athlete, and a lost Connection is skipped; still never a token. providers/README.md, "Background jobs".
GRANT SELECT (provider_athlete_id, lost_at) ON providers.connections TO trainwise_jobs;
