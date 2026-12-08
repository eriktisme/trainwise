-- providers/README.md, "One run at a time". Read and written only as the Athlete; no query across athletes reads them.
GRANT SELECT, INSERT, UPDATE, DELETE ON providers.delivery_leases TO trainwise_api;
--> statement-breakpoint
CREATE POLICY delivery_leases_select ON providers.delivery_leases FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY delivery_leases_insert ON providers.delivery_leases FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY delivery_leases_update ON providers.delivery_leases FOR UPDATE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY delivery_leases_delete ON providers.delivery_leases FOR DELETE TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- Erasing an account, as domain/erasure/README.md describes.
GRANT SELECT (athlete_id), DELETE ON providers.delivery_leases TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY delivery_leases_erase_select ON providers.delivery_leases FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY delivery_leases_erase ON providers.delivery_leases FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE providers.delivery_leases FORCE ROW LEVEL SECURITY;
