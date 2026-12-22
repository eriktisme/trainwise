-- domain/console/README.md, "The audit log": the console adds a line and reads them all, and no one changes one but the erasure.
GRANT USAGE ON SCHEMA console TO trainwise_console;
--> statement-breakpoint
GRANT SELECT ON console.audit_lines TO trainwise_console;
--> statement-breakpoint
-- The database numbers and dates a line, so the console can neither backdate one nor call an Athlete erased.
GRANT INSERT (operator, athlete_id, action, reason, ticket_number) ON console.audit_lines TO trainwise_console;
--> statement-breakpoint
-- Everyone's lines, since the Audit log page lists them; a line is what an operator did, not an Athlete's data.
CREATE POLICY audit_lines_console_select ON console.audit_lines FOR SELECT TO trainwise_console
  USING (true);
--> statement-breakpoint
-- A line names the Athlete the same transaction looks at, or no one, so it cannot be about somebody else.
CREATE POLICY audit_lines_console_insert ON console.audit_lines FOR INSERT TO trainwise_console
  WITH CHECK (athlete_id IS NULL OR athlete_id = (SELECT athletes.console_athlete_id()));
--> statement-breakpoint
GRANT USAGE ON SCHEMA console TO trainwise_erasure;
--> statement-breakpoint
GRANT UPDATE (athlete_id, erased) ON console.audit_lines TO trainwise_erasure;
--> statement-breakpoint
-- The erasure may only take its own Athlete's lines away from them, never touch another's or leave one half done.
CREATE POLICY audit_lines_erase ON console.audit_lines FOR UPDATE TO trainwise_erasure
  USING (athlete_id = (SELECT athletes.current_athlete_id()))
  WITH CHECK (erased AND athlete_id <> (SELECT athletes.current_athlete_id()));
--> statement-breakpoint
ALTER TABLE console.audit_lines FORCE ROW LEVEL SECURITY;
