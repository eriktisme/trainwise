-- training/README.md, "Perceived effort": the API sets, changes and takes back the Athlete's own answer, and reads it for an Update.
GRANT SELECT, INSERT, UPDATE, DELETE ON training.perceived_efforts TO trainwise_api;
--> statement-breakpoint
CREATE POLICY perceived_efforts_select ON training.perceived_efforts FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY perceived_efforts_insert ON training.perceived_efforts FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY perceived_efforts_update ON training.perceived_efforts FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY perceived_efforts_delete ON training.perceived_efforts FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE training.perceived_efforts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Erasing an account; domain/erasure/README.md.
GRANT SELECT (athlete_id), DELETE ON training.perceived_efforts TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY perceived_efforts_erase_select ON training.perceived_efforts FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY perceived_efforts_erase ON training.perceived_efforts FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
