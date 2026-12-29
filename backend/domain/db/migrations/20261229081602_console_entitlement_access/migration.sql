-- What the Subscription tab in the console reads. Never the product's ID, since billing says which one it is.
GRANT SELECT (athlete_id, active, ends_at, kind, store, billing, renews, had_trial, read_at) ON athletes.entitlements TO trainwise_console;
--> statement-breakpoint
CREATE POLICY entitlements_console ON athletes.entitlements FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
