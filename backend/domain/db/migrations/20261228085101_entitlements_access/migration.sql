-- athletes/README.md, "Entitlements": only the mirror writes one, from RevenueCat, and a request reads it.
GRANT SELECT ON athletes.entitlements TO trainwise_api;
--> statement-breakpoint
CREATE POLICY entitlements_select ON athletes.entitlements FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON athletes.entitlements TO trainwise_mirror;
--> statement-breakpoint
CREATE POLICY entitlements_mirror_select ON athletes.entitlements FOR SELECT TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY entitlements_mirror_insert ON athletes.entitlements FOR INSERT TO trainwise_mirror
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY entitlements_mirror_update ON athletes.entitlements FOR UPDATE TO trainwise_mirror
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
-- The nightly run finds whose has ended.
GRANT SELECT (athlete_id, active, ends_at) ON athletes.entitlements TO trainwise_jobs;
--> statement-breakpoint
CREATE POLICY entitlements_across ON athletes.entitlements FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
--> statement-breakpoint
GRANT SELECT (athlete_id), DELETE ON athletes.entitlements TO trainwise_erasure;
--> statement-breakpoint
CREATE POLICY entitlements_erase_select ON athletes.entitlements FOR SELECT TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
CREATE POLICY entitlements_erase ON athletes.entitlements FOR DELETE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE athletes.entitlements FORCE ROW LEVEL SECURITY;
