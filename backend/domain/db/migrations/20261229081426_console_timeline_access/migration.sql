-- What the Timeline tab in the console reads. backend/README.md, "The console, one Athlete at a time".
-- Whether their access through a subscription ended and when, never the product, the price or the store.
GRANT SELECT (athlete_id, active, ends_at) ON athletes.entitlements TO trainwise_console;
--> statement-breakpoint
CREATE POLICY entitlements_console ON athletes.entitlements FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
