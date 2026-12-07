-- What the API's role may do in the athletes schema. drizzle-kit writes the
-- tables and their policies, but not grants, so each context's schema gets a
-- migration like this one after its tables.
GRANT USAGE ON SCHEMA athletes TO trainwise_api;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON athletes.athletes, athletes.athlete_profiles TO trainwise_api;
--> statement-breakpoint
-- Policies apply to the tables' owner too, the login that ran this migration,
-- unless it bypasses row-level security outright, as a superuser does.
ALTER TABLE athletes.athletes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE athletes.athlete_profiles FORCE ROW LEVEL SECURITY;
